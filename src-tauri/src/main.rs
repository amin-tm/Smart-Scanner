// ScanLite - native shell (Tauri 2).
// Keeps the app resident in the tray after the first launch, so the next start is instant.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

mod export_files;

use tauri::{
    ipc::{InvokeBody, Request},
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

struct Flags {
    /// closing the window hides it to the tray instead of quitting
    background: AtomicBool,
    /// started by "run with Windows": stay hidden until the user asks for the window
    hidden_start: bool,
    shown_once: AtomicBool,
}

/// Branding changed, but Windows retains the old Run value after an upgrade.
/// Remove only our known legacy executable registration.
#[cfg(windows)]
fn migrate_legacy_autostart(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    use winreg::{enums::{HKEY_CURRENT_USER, KEY_READ, KEY_WRITE}, RegKey};
    let run = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(
        r"Software\Microsoft\Windows\CurrentVersion\Run", KEY_READ | KEY_WRITE,
    )?;
    let legacy: String = match run.get_value("SmartScanner") {
        Ok(value) => value,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    let normalized = legacy.to_ascii_lowercase().replace('/', "\\");
    if !normalized.contains(r"\smartscanner\smart-scanner.exe") {
        return Ok(());
    }
    // Write the current path before deleting the previous launch entry.
    app.autolaunch().enable()?;
    run.delete_value("SmartScanner")?;
    Ok(())
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        if !app.state::<Flags>().shown_once.swap(true, Ordering::SeqCst) {
            let _ = w.maximize();
        }
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg(windows)]
fn drive_dir() -> Option<PathBuf> {
    for d in ["E:\\", "D:\\"] {
        if std::path::Path::new(d).exists() {
            let dir = PathBuf::from(d).join("Scans");
            if fs::create_dir_all(&dir).is_ok() {
                return Some(dir);
            }
        }
    }
    None
}

#[cfg(not(windows))]
fn drive_dir() -> Option<PathBuf> {
    None
}

/// E:\Scans (or D:\Scans) when such a drive exists, otherwise Documents\Scans
fn default_dir(app: &AppHandle) -> PathBuf {
    drive_dir().unwrap_or_else(|| {
        app.path()
            .document_dir()
            .map(|d| d.join("Scans"))
            .unwrap_or_else(|_| PathBuf::from("Scans"))
    })
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok());
            if let Some(v) = hex {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
fn app_ready(app: AppHandle) {
    let flags = app.state::<Flags>();
    if !flags.hidden_start && !flags.shown_once.load(Ordering::SeqCst) {
        show_main(&app);
    }
}

#[tauri::command]
fn get_default_dir(app: AppHandle) -> String {
    default_dir(&app).to_string_lossy().into_owned()
}

#[tauri::command]
async fn choose_dir(app: AppHandle, current: Option<String>) -> Option<String> {
    let mut dlg = app.dialog().file();
    if let Some(c) = current.filter(|c| !c.is_empty()) {
        dlg = dlg.set_directory(c);
    }
    dlg.blocking_pick_folder()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().into_owned())
}

fn checked_image_folder(folder: &str) -> Result<PathBuf, String> {
    let dir = fs::canonicalize(folder)
        .map_err(|error| format!("باز کردن پوشهٔ انتخاب‌شده ممکن نشد: {error}"))?;
    if !dir.is_dir() {
        return Err("مسیر انتخاب‌شده باید پوشه باشد.".into());
    }
    Ok(dir)
}

#[tauri::command]
fn validate_image_folder(folder: String) -> Result<String, String> {
    checked_image_folder(&folder).map(|path| path.to_string_lossy().into_owned())
}

/// The export arrives as the raw request body (no JSON / base64 overhead); folder and file name in headers.
#[tauri::command]
async fn save_export(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let data = match request.body() {
        InvokeBody::Raw(d) => d.clone(),
        _ => return Err("Export data missing".into()),
    };
    let header = |k: &str| -> String {
        request
            .headers()
            .get(k)
            .and_then(|v| v.to_str().ok())
            .map(percent_decode)
            .unwrap_or_default()
    };
    let dir_s = header("x-dir");
    let mut name: String = header("x-filename")
        .chars()
        .map(|c| if "\\/:*?\"<>|".contains(c) { '_' } else { c })
        .collect();
    if name.trim().is_empty() {
        name = "Scan.pdf".into();
    }
    let is_jpeg = name.to_ascii_lowercase().ends_with(".jpg") || name.to_ascii_lowercase().ends_with(".jpeg");
    // Slow/removable/network drives must not block the native window's event
    // loop. Reserve the actual filename atomically for both PDFs and JPGs.
    tauri::async_runtime::spawn_blocking(move || {
        let dir = if is_jpeg {
            checked_image_folder(&dir_s)?
        } else {
            let mut dir = if dir_s.is_empty() { default_dir(&app) } else { PathBuf::from(dir_s) };
            if fs::create_dir_all(&dir).is_err() {
                dir = default_dir(&app);
                fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            }
            dir
        };
        export_files::write_unique(&dir, &name, &data)
            .map(|path| path.to_string_lossy().into_owned())
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn open_path(app: AppHandle, path: String) {
    let _ = app.opener().open_path(path, None::<&str>);
}

#[tauri::command]
fn show_in_folder(app: AppHandle, path: String) {
    let _ = app.opener().reveal_item_in_dir(path);
}

#[tauri::command]
fn set_background_mode(app: AppHandle, enabled: bool) {
    app.state::<Flags>().background.store(enabled, Ordering::SeqCst);
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> bool {
    let m = app.autolaunch();
    let _ = if enabled { m.enable() } else { m.disable() };
    m.is_enabled().unwrap_or(false)
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// Called only after the UI has durably saved and closed the open document.
#[tauri::command]
fn finish_window_close(app: AppHandle) {
    if app.state::<Flags>().background.load(Ordering::SeqCst) {
        if let Some(window) = app.get_webview_window("main") { let _ = window.hide(); }
    } else {
        app.exit(0);
    }
}

/// Queries the signed update feed.  None means that this installation is current.
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<String>, String> {
    let updater = app.updater_builder().timeout(Duration::from_secs(8)).build().map_err(|e| e.to_string())?;
    let available = updater.check().await.map_err(|e| e.to_string())?;
    Ok(available.map(|release| release.version))
}

/// Re-checks and installs only a signed, newer release. The Windows NSIS updater
/// exits this application as part of the installation process.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<bool, String> {
    let updater = app.updater_builder().timeout(Duration::from_secs(8)).build().map_err(|e| e.to_string())?;
    let Some(mut release) = updater.check().await.map_err(|e| e.to_string())? else {
        return Ok(false);
    };
    // The tiny manifest check and the installer download need different limits.
    release.timeout = Some(Duration::from_secs(180));
    release
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    Ok(true)
}

fn main() {
    let hidden_start = std::env::args().any(|a| a == "--hidden");

    tauri::Builder::default()
        // a second launch only brings the already running (resident) window to the front
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .manage(Flags {
            background: AtomicBool::new(true),
            hidden_start,
            shown_once: AtomicBool::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            app_ready,
            get_default_dir,
            choose_dir,
            save_export,
            validate_image_folder,
            open_path,
            show_in_folder,
            set_background_mode,
            get_autostart,
            set_autostart,
            quit_app,
            finish_window_close,
            check_update,
            install_update
        ])
        .setup(|app| {
            #[cfg(windows)]
            if let Err(error) = migrate_legacy_autostart(app.handle()) {
                eprintln!("Legacy startup migration failed: {error}");
            }
            // First launch after installation: register a hidden "run with Windows"
            // entry so the app is already running (warm) whenever the icon is clicked.
            if let Ok(dir) = app.path().app_config_dir() {
                let marker = dir.join(".first-run-done");
                if !marker.exists() {
                    let _ = fs::create_dir_all(&dir);
                    let _ = app.autolaunch().enable();
                    let _ = fs::write(&marker, b"1");
                }
            }
            let show = MenuItem::with_id(app, "show", "باز کردن اسکنر", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "خروج کامل", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("ScanLite")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                // Await IndexedDB saving before hiding OR exiting the WebView.
                if let Some(webview) = window.app_handle().get_webview_window(window.label()) {
                    let _ = webview.eval("window.dispatchEvent(new Event('scanlite:close-requested'))");
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running ScanLite");
}
