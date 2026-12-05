use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
};

/// Reserve a new file in one operation. An existence check followed by write()
/// can overwrite another export if a name is taken between those two calls.
pub fn write_unique(dir: &Path, name: &str, data: &[u8]) -> io::Result<PathBuf> {
    let requested = Path::new(name);
    let stem = requested.file_stem().and_then(|s| s.to_str()).unwrap_or("Scan");
    let ext = requested.extension().and_then(|s| s.to_str()).unwrap_or("pdf");
    let mut suffix = 1u64;
    loop {
        let path = if suffix == 1 { dir.join(name) } else { dir.join(format!("{stem} ({suffix}).{ext}")) };
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if let Err(error) = file.write_all(data) {
                    // This file was created by this call, so cleanup never
                    // removes a pre-existing user file or someone else's export.
                    drop(file);
                    let _ = fs::remove_file(&path);
                    return Err(error);
                }
                return Ok(path);
            }
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => suffix += 1,
            Err(error) => return Err(error),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::Arc, thread, time::{SystemTime, UNIX_EPOCH}};

    #[test]
    fn concurrent_exports_never_overwrite_an_existing_file() {
        let id = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = Arc::new(std::env::temp_dir().join(format!("scanlite-export-{}-{id}", std::process::id())));
        fs::create_dir(&*dir).unwrap();
        fs::write(dir.join("document.pdf"), b"existing").unwrap();
        let threads: Vec<_> = (0..4).map(|index| {
            let dir = Arc::clone(&dir);
            thread::spawn(move || {
                let bytes = format!("export-{index}");
                let path = write_unique(&dir, "document.pdf", bytes.as_bytes()).unwrap();
                (path, bytes)
            })
        }).collect();
        let outputs: Vec<_> = threads.into_iter().map(|t| t.join().unwrap()).collect();
        assert_eq!(fs::read(dir.join("document.pdf")).unwrap(), b"existing");
        for (index, (path, bytes)) in outputs.iter().enumerate() {
            assert_eq!(fs::read(path).unwrap(), bytes.as_bytes());
            assert!(outputs[..index].iter().all(|(previous, _)| previous != path));
            fs::remove_file(path).unwrap();
        }
        fs::remove_file(dir.join("document.pdf")).unwrap();
        fs::remove_dir(&*dir).unwrap();
    }

    #[test]
    fn jpg_conflicts_get_the_same_safe_naming_as_pdf() {
        let id = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("scanlite-jpg-{}-{id}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let first = write_unique(&dir, "page.jpg", b"first").unwrap();
        let second = write_unique(&dir, "page.jpg", b"second").unwrap();
        assert_eq!(second.file_name().unwrap(), "page (2).jpg");
        assert_eq!(fs::read(&first).unwrap(), b"first");
        assert_eq!(fs::read(&second).unwrap(), b"second");
        fs::remove_file(first).unwrap();
        fs::remove_file(second).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
