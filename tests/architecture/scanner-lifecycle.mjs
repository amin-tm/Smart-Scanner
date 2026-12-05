import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { writeFile, mkdir } from 'node:fs/promises';

// Exercise the real scanner hook against controlled completion order. These
// mocks replace only React scheduling and the worker/filesystem boundaries.
const modules = {
  react: `const r=()=>globalThis.scannerTestRuntime;
    export const useRef=v=>{const x=r(),i=x.cursor++;return x.slots[i]??=( {current:v} )};
    export const useState=v=>{const x=r(),i=x.cursor++;if(!(i in x.slots))x.slots[i]=typeof v==='function'?v():v;return[x.slots[i],v=>{x.slots[i]=typeof v==='function'?v(x.slots[i]):v}]};
    export const useCallback=f=>f; export const useEffect=()=>{};`,
  './engine': `const pool=kind=>({run:msg=>new Promise((resolve,reject)=>globalThis.scannerTestRuntime.requests.push({kind,msg,resolve,reject})),prioritize(){},cancelQueued(){}});
    export const previewPool=pool('preview'),batchPool=pool('final'),detectionPool=pool('detect'); export const warmEngine=()=>{};`,
  './heif': `export const isHeifFile=(b,n)=>/\\.hei[cf]$/i.test(n)||/^image\\/hei[cf]/.test(b.type);
    export const warmHeifDecoder=()=>{}; export const decodeHeif=()=>Promise.reject(new Error('Unexpected HEIC decode in PNG fixture'));`,
  './history': `export const saveDocument=async doc=>{const r=globalThis.scannerTestRuntime;r.saved.push(doc);if(r.historyFailure)throw new Error('Storage full');if(r.historyWait)await r.historyWait.promise;};`,
  './desktop': `export const isDesktop=()=>true; export const getDefaultDir=async()=>'';
    export const pickImageFolder=async()=> 'C:/unit-test';
    export const saveExportNative=async(data,dir,name)=>{const r=globalThis.scannerTestRuntime;r.writes.push({data,dir,name});if(r.writeWait)await r.writeWait.promise;return 'C:/unit-test/'+name;};
    export const openPath=async()=>{},showInFolder=async()=>{},downloadBlob=()=>{};`,
  './storage': `import {DEFAULT_SETTINGS} from ${JSON.stringify(fileURLToPath(new URL('../../src/lib/types.ts', import.meta.url)))};
    export const loadSettings=()=>({...DEFAULT_SETTINGS,autoDetect:false,openAfterSave:false,...globalThis.scannerTestRuntime.preferences});
    export const saveSettings=()=>{}; export const timestamp=()=> 'test';`,
  './pdfImport': `export const renderPdf=async()=>0;`,
};
const output = await build({
  entryPoints: ['src/lib/useScanner.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'scanner-boundaries', setup(b) {
    b.onResolve({ filter: /^(react|\.\/(engine|heif|history|desktop|storage|pdfImport))$/ }, args => ({ path: args.path, namespace: 'test-boundary' }));
    b.onLoad({ filter: /.*/, namespace: 'test-boundary' }, args => ({ contents: modules[args.path], loader: 'js', resolveDir: process.cwd() }));
  } }],
});
await mkdir('.test-output', { recursive: true });
await writeFile('.test-output/scanner-lifecycle.mjs', output.outputFiles[0].text);
const { useScanner } = await import(pathToFileURL(process.cwd() + '/.test-output/scanner-lifecycle.mjs').href);

function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
const flush = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
globalThis.createImageBitmap = async () => { throw new Error('Cover omitted in source-state fixtures'); };
globalThis.Image = class {
  naturalWidth = 600;
  naturalHeight = 800;
  decode() {
    const r = globalThis.scannerTestRuntime;
    if (r.failNextDecode) { r.failNextDecode = false; return Promise.reject(new Error('Invalid image')); }
    if (r.manualDecode) { const wait = deferred(); r.decodes.push(wait); return wait.promise; }
    return Promise.resolve();
  }
};
function setup(preferences = {}) {
  const runtime = { slots: [], cursor: 0, preferences, requests: [], saved: [], writes: [], decodes: [] };
  globalThis.scannerTestRuntime = runtime;
  runtime.api = () => { runtime.cursor = 0; return useScanner(); };
  runtime.request = kind => {
    const request = runtime.requests.find(r => r.kind === kind && !r.finished);
    assert.ok(request, `Expected a pending ${kind} request`);
    request.finished = true;
    return request;
  };
  return runtime;
}
const pageFile = name => new File(['image'], name, { type: 'image/png' });
async function add(runtime, name = 'page.png') { await runtime.api().addFiles([pageFile(name)]); await flush(); return runtime.api().pages.at(-1); }
const history = (page, id = 'history') => ({ id, name: 'Saved', updated: 1, pages: [page] });
const processed = (width = 600) => ({ out: new Blob(['jpeg'], { type: 'image/jpeg' }), outW: width, outH: 800 });

{
  const r = setup(); const page = await add(r);
  r.api().requestPreview(page.id);
  const old = r.request('preview');
  r.api().openDocument(history(page));
  r.api().requestPreview(page.id);
  const current = r.request('preview');
  old.resolve(processed(601)); await flush();
  assert.equal(r.api().pages[0].prev, undefined, 'A previous document session must not overwrite reopened history with the same page ID.');
  current.resolve(processed(602)); await flush();
  assert.equal(r.api().pages[0].prev.width, 602);
}
{
  const r = setup({ autoDetect: true }); const page = await add(r);
  const old = r.request('detect');
  const quad = [{ x: .1, y: .1 }, { x: .9, y: .1 }, { x: .9, y: .9 }, { x: .1, y: .9 }];
  r.api().openDocument(history({ ...page, autoCropPending: false, quad, detected: false }));
  old.resolve({ found: true, quad: [{ x: .2, y: .2 }, { x: .8, y: .2 }, { x: .8, y: .8 }, { x: .2, y: .8 }] }); await flush();
  assert.deepEqual(r.api().pages[0].quad, quad, 'A late detector must not replace a crop restored from history.');
  assert.equal(r.api().pages[0].detected, false);
}
{
  const r = setup(); await add(r);
  r.failNextDecode = true; await add(r, 'damaged.png');
  assert.equal(r.api().pages[1].status, 'error');
  await r.api().exportPdf();
  assert.equal(r.requests.filter(q => q.kind === 'final').length, 0, 'PDF must not silently omit an unreadable page.');
  assert.equal(r.writes.length, 0);
  assert.equal(r.api().pages.length, 2);
  assert.match(r.api().error, /همهٔ صفحه/);
}
{
  const r = setup({ clearAfterExport: true }); const page = await add(r);
  r.writeWait = deferred();
  const exporting = r.api().exportPdf();
  r.request('final').resolve(processed()); await flush();
  assert.equal(r.writes.length, 1);
  await add(r, 'new-page.png');
  r.writeWait.resolve(); await exporting;
  assert.equal(r.api().pages.length, 2, 'Finishing an older export must not clear newly imported pages.');
  assert.equal(r.api().pages[0].id, page.id);
}
{
  const r = setup({ clearAfterExport: true }); const page = await add(r);
  r.writeWait = deferred(); const exporting = r.api().exportPdf();
  r.request('final').resolve(processed()); await flush();
  r.api().edit(page.id, { rotation: 1 }, false);
  r.writeWait.resolve(); await exporting;
  assert.equal(r.api().pages[0].rotation, 1, 'Edits made while the native file is being written must stay open.');
}
{
  const r = setup({ clearAfterExport: true }); const page = await add(r);
  r.writeWait = deferred(); const exporting = r.api().exportPdf();
  r.request('final').resolve(processed()); await flush();
  r.api().openDocument(history({ ...page, id: 'other-page', rotation: 2 }, 'other-document'));
  r.writeWait.resolve(); await exporting;
  assert.equal(r.api().pages[0].id, 'other-page');
  assert.equal(r.api().result, null, 'An export from a closed document must not publish into the new session.');
}
{
  const r = setup({ clearAfterExport: true }); await add(r);
  const exporting = r.api().exportPdf(); r.request('final').resolve(processed()); await exporting;
  assert.equal(r.saved.length, 1, 'A quick export must save history before automatic clearing can cancel its autosave timer.');
  assert.equal(r.saved[0].pages.length, 1);
  assert.equal(r.api().pages.length, 0);
}
{
  const r = setup({ clearAfterExport: true }); const page = await add(r);
  r.historyWait = deferred();
  const exporting = r.api().exportPdf(); r.request('final').resolve(processed()); await flush();
  assert.equal(r.saved.length, 1);
  r.api().openDocument(history({ ...page, id: 'later-page' }, 'later-document'));
  r.historyWait.resolve(); await exporting;
  assert.equal(r.api().pages[0].id, 'later-page');
  assert.equal(r.api().result, null, 'History completion for an older export must not publish into a later document.');
}
{
  const r = setup(); await add(r);
  r.historyFailure = true;
  assert.equal(await r.api().goHome(), false);
  assert.equal(r.api().pages.length, 1, 'Do not discard the open document if durable saving fails.');
}
{
  const r = setup(); const page = await add(r); r.historyWait = deferred();
  const leaving = r.api().goHome(); await flush();
  r.api().openDocument(history({ ...page, id: 'new-session-page' }, 'new-session'));
  r.historyWait.resolve();
  assert.equal(await leaving, false);
  assert.equal(r.api().pages[0].id, 'new-session-page', 'A delayed Home save must not clear a subsequently opened document.');
}
{
  const r = setup(); const page = await add(r); r.historyWait = deferred();
  const leaving = r.api().goHome(); await flush();
  r.api().edit(page.id, { rotation: 1 }, false);
  r.historyWait.resolve();
  assert.equal(await leaving, false);
  assert.equal(r.api().pages[0].rotation, 1, 'Home must not discard edits made after its history snapshot was captured.');
}
{
  const r = setup(); r.manualDecode = true;
  const pending = await add(r); assert.equal(pending.status, 'working');
  assert.equal(await r.api().goHome(), true);
  assert.equal(r.saved[0].pages[0].width, 0, 'Keep the original file even if decoding has not finished.');
  r.api().openDocument(r.saved[0]);
  const old = r.decodes[0], current = r.decodes[1];
  assert.ok(current, 'Reopen must resume unfinished decoding.');
  old.resolve(); await flush();
  assert.equal(r.api().pages[0].status, 'working', 'Old decode completion must not mark the reopened pending page ready.');
  current.resolve(); await flush();
  assert.equal(r.api().pages[0].status, 'ready');
  assert.equal(r.api().pages[0].width, 600);
}
{
  const r = setup(); const page = await add(r);
  r.api().openDocument(history({ ...page, name: 'camera.heic' }));
  assert.equal(r.api().pages[0].status, 'ready');
  assert.ok(r.api().pages[0].srcUrl, 'A previously converted HEIC source must keep a usable crop-editor URL.');
  assert.equal(r.requests.length, 0, 'Do not decode an already normalized PNG again solely because its name ends in HEIC.');
}
{
  const r = setup(); const page = await add(r);
  r.api().openDocument(history({ ...page, autoCropPending: true })); await flush();
  const detecting = r.request('detect');
  assert.equal(r.api().pages[0].autoCropPending, true, 'An unfinished saved auto-crop must resume on reopening.');
  detecting.resolve({ found: false, quad: page.quad }); await flush();
  assert.equal(r.api().pages[0].autoCropPending, false);
}
console.log('Scanner architecture: session races, complete exports, non-destructive clearing, durable history and pending-page recovery passed.');
