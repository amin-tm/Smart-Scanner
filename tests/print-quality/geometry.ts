import assert from 'node:assert/strict';
import { warpPerspective, type RGBAImage } from '../../src/lib/imageproc';
import { printDensity, printProfile, MAX_PRINT_PIXELS, MAX_SOURCE_PIXELS } from '../../src/lib/printQuality';
import { planFinalRender } from '../../src/lib/renderPlan';
import { FULL_QUAD, type Quad } from '../../src/lib/types';
import { loadSettings, saveSettings } from '../../src/lib/storage';

const width = 97, height = 61;
const data = new Uint8ClampedArray(width * height * 4);
for (let i = 0; i < data.length; i += 4) data.set([(i * 3) % 256, (i * 13) % 256, (i * 47) % 256, 255], i);
const source: RGBAImage = { width, height, data };
for (const rotation of [0, 1, 2, 3]) {
  const plan = planFinalRender(width, height, FULL_QUAD, rotation, 7016, 8770);
  const output = warpPerspective(source, plan.quad, plan.outW, plan.outH);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const ox = rotation === 1 ? height - 1 - y : rotation === 2 ? width - 1 - x : rotation === 3 ? y : x;
    const oy = rotation === 1 ? x : rotation === 2 ? height - 1 - y : rotation === 3 ? width - 1 - x : y;
    assert.deepEqual(output.data.subarray((oy * output.width + ox) * 4, (oy * output.width + ox) * 4 + 4), data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));
  }
}

// Small page inside a 48MP photograph must retain its native text pixels.
const crop: Quad = [{ x: .25, y: .2 }, { x: .4375, y: .2 }, { x: .4375, y: .55 }, { x: .25, y: .55 }];
const region = planFinalRender(8000, 6000, crop, 0, 7016, 8770);
assert.equal(region.outW, 1500);
assert.equal(region.outH, 2100);
assert.ok(region.sampleW >= 1500 && region.sampleW <= 1510);
assert.ok(region.sampleH >= 2100 && region.sampleH <= 2110);
assert.ok(region.sampleW * region.sampleH < 4_000_000, 'Do not allocate the whole large photograph for a small crop.');
const huge = planFinalRender(40_000, 30_000, FULL_QUAD, 0, 10_000, 12_500);
assert.ok(huge.outW * huge.outH <= MAX_PRINT_PIXELS);
assert.ok(huge.sampleW * huge.sampleH <= MAX_SOURCE_PIXELS + huge.sampleW + huge.sampleH);
const small = planFinalRender(600, 800, FULL_QUAD, 0, 7016, 8770);
assert.deepEqual([small.outW, small.outH], [600, 800], 'Do not fabricate detail by doubling a small image.');
assert.equal(printProfile('standard', 'a4').maxOut, 3508);
assert.equal(printProfile('standard', 'a3').maxOut, 4961);
assert.equal(printProfile('high', 'a4').maxOut, 7016);
assert.equal(printProfile('high', 'a3').maxOut, 9921);
assert.equal(printDensity(2480, 3508, 'a4'), 300);
assert.equal(printDensity(4961, 7016, 'a4'), 600);
assert.equal(printDensity(3508, 2480, 'a4'), 300);

const values = new Map<string, string>();
globalThis.localStorage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } } as Storage;
assert.equal(loadSettings().quality, 'high');
values.set('smart-scanner:settings:v2', JSON.stringify({ quality: 'standard', saveDir: 'kept' }));
assert.equal(loadSettings().quality, 'high', 'Existing users receive the print default once.');
assert.equal(loadSettings().saveDir, 'kept');
saveSettings({ ...loadSettings(), quality: 'standard' });
assert.equal(loadSettings().quality, 'standard', 'Respect an explicit choice after migration.');
values.set('smart-scanner:settings:v2', JSON.stringify({ quality: 'fast' }));
assert.equal(loadSettings().quality, 'fast');
console.log('Print geometry: native crop resolution, exact rotations, memory bounds, paper density and settings migration passed.');
