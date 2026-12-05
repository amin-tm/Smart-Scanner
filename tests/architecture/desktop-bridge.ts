import assert from 'node:assert/strict';
import { pickImageFolder, saveExportNative } from '../../src/lib/desktop';

const calls: Array<{ command: string; args: unknown; options: unknown }> = [];
let mode: 'cancel' | 'fail' | 'selected' = 'cancel';
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { __TAURI__: { core: { invoke: async (command: string, args: unknown, options: unknown) => {
    calls.push({ command, args, options });
    if (command === 'choose_dir') {
      if (mode === 'fail') throw new Error('dialog failed');
      return mode === 'cancel' ? null : 'C:/اسناد منتخب';
    }
    if (command === 'validate_image_folder') return 'C:/اسناد منتخب';
    return 'C:/اسناد منتخب/سند.jpg';
  } } } },
});

assert.equal(await pickImageFolder(''), null);
assert.equal(calls.some(call => call.command === 'validate_image_folder'), false, 'Cancel must not validate or export.');
mode = 'fail';
await assert.rejects(pickImageFolder(''), /dialog failed/, 'A native dialog error must not be mistaken for cancellation.');
mode = 'selected';
assert.equal(await pickImageFolder(''), 'C:/اسناد منتخب');
const data = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
await saveExportNative(data, 'C:/اسناد منتخب', 'سند.jpg');
const save = calls.find(call => call.command === 'save_export')!;
assert.equal(save.args, data, 'Native export must retain raw binary IPC.');
assert.deepEqual(save.options, { headers: { 'x-dir': encodeURIComponent('C:/اسناد منتخب'), 'x-filename': encodeURIComponent('سند.jpg') } });
delete (globalThis as { window?: unknown }).window;
console.log('Desktop bridge: cancellation, error propagation, Unicode paths and raw binary export passed.');
