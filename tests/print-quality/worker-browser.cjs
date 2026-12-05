// Optional real-canvas regression. Playwright may be supplied by the host rather
// than adding a browser/download to the lightweight application's dependencies.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { build } = require('esbuild');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  await build({ entryPoints: ['src/workers/proc.worker.ts'], outfile: '.test-output/print-quality-worker.js', bundle: true, format: 'esm' });
  const browser = await chromium.launch({ executablePath: process.env.SCANNER_BROWSER || undefined });
  try {
    const page = await browser.newPage();
    await page.goto(process.env.SCANNER_TEST_URL || 'http://127.0.0.1:5194/');
    const results = await page.evaluate(async code => {
      async function render(blob, width, height, extra = {}) {
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        const worker = new Worker(url, { type: 'module' });
        let timer;
        try {
          return await new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new Error('Print worker timed out')), 30000);
            worker.onerror = event => reject(new Error(event.message));
            worker.onmessage = ({ data }) => data.ok ? resolve(data.result) : reject(new Error(data.error));
            worker.postMessage({ type: 'process', id: 'print-test', blob, quad: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], rotation: 0,
              filter: 'original', adjust: { brightness: 0, contrast: 0, sharpness: 0, strength: 78, threshold: 58 }, cleanEdges: false,
              srcMax: 8770, maxOut: 7016, jpeg: 1, bicubic: true, upscale: false, printSize: 'a4', cache: false, thumbs: [], ...extra });
          });
        } finally { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); }
      }
      async function pixels(result, width = result.outW, height = result.outH) {
        const bitmap = await createImageBitmap(result.out), cv = new OffscreenCanvas(width, height), c = cv.getContext('2d');
        c.drawImage(bitmap, 0, 0, width, height); bitmap.close();
        return c.getImageData(0, 0, width, height);
      }
      const cv = new OffscreenCanvas(8000, 6000), c = cv.getContext('2d');
      c.fillStyle = '#888'; c.fillRect(0, 0, cv.width, cv.height);
      c.fillStyle = '#e1e1e1'; c.fillRect(2000, 1200, 1500, 2100);
      c.fillStyle = '#191919'; for (let x = 2100; x < 2700; x += 4) c.fillRect(x, 1500, 1, 200);
      const reference = c.getImageData(2100, 1500, 600, 200).data;
      const crop = await render(await cv.convertToBlob({ type: 'image/png' }), 8000, 6000,
        { quad: [{ x: .25, y: .2 }, { x: .4375, y: .2 }, { x: .4375, y: .55 }, { x: .25, y: .55 }] });
      const actual = await pixels(crop);
      let error = 0;
      for (let y = 0; y < 200; y++) for (let x = 0; x < 600; x++) error += Math.abs(actual.data[((y + 300) * actual.width + x + 100) * 4] - reference[(y * 600 + x) * 4]);

      const small = new OffscreenCanvas(97, 61), sc = small.getContext('2d');
      sc.fillStyle = 'white'; sc.fillRect(0, 0, 97, 61); sc.fillStyle = '#205090'; sc.fillRect(0, 0, 20, 20);
      const original = await small.convertToBlob({ type: 'image/png' });
      const rotations = [];
      for (let rotation = 0; rotation < 4; rotation++) {
        const output = await render(original, 97, 61, { rotation });
        const im = await pixels(output);
        const [x, y] = [[10, 10], [50, 10], [86, 50], [10, 86]][rotation];
        const p = (y * im.width + x) * 4;
        rotations.push({ dimensions: [im.width, im.height], color: Array.from(im.data.slice(p, p + 3)) });
      }

      const check = new OffscreenCanvas(1920, 1920), cx = check.getContext('2d'), pattern = cx.createImageData(1920, 1920);
      for (let y = 0; y < 1920; y++) for (let x = 0; x < 1920; x++) {
        const i = (y * 1920 + x) * 4, v = (x + y) % 2 ? 255 : 0; pattern.data.set([v, v, v, 255], i);
      }
      cx.putImageData(pattern, 0, 0);
      const reduced = await pixels(await render(await check.convertToBlob({ type: 'image/png' }), 1920, 1920, { srcMax: 800, maxOut: 640 }));
      let total = 0, squares = 0, count = 0;
      for (let y = 10; y < 630; y++) for (let x = 10; x < 630; x++) {
        const value = reduced.data[(y * reduced.width + x) * 4]; total += value; squares += value * value; count++;
      }
      const mean = total / count;
      return { crop: [crop.outW, crop.outH], cropMAE: error / 120000, rotations, minification: { mean, sd: Math.sqrt(squares / count - mean * mean) } };
    }, fs.readFileSync('.test-output/print-quality-worker.js', 'utf8'));
    assert.deepEqual(results.crop, [1500, 2100]);
    assert.ok(results.cropMAE < 2, 'Native one-pixel strokes must survive a small crop of a large original.');
    for (let k = 0; k < 4; k++) {
      assert.deepEqual(results.rotations[k].dimensions, k % 2 ? [61, 97] : [97, 61]);
      results.rotations[k].color.forEach((value, i) => assert.ok(Math.abs(value - [32, 80, 144][i]) <= 3));
    }
    assert.ok(Math.abs(results.minification.mean - 127.5) < 3 && results.minification.sd < 4, 'Reduction must average fine detail rather than alias it.');
    console.log('Real print worker:', results);
  } finally { await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 2000))]); }
})().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
