const { contextBridge, ipcRenderer } = require('electron');
const commands = new Set([
  'app_ready', 'get_default_dir', 'choose_dir', 'open_path', 'show_in_folder',
  'set_background_mode', 'get_autostart', 'set_autostart', 'quit_app',
  'save_export', 'validate_image_folder', 'check_update', 'install_update', 'get_version',
]);
contextBridge.exposeInMainWorld('scanliteDesktop', {
  invoke(command, args, options) {
    if (!commands.has(command)) return Promise.reject(new Error('Unknown desktop command'));
    return ipcRenderer.invoke('scanlite:' + command, args, options);
  },
});
