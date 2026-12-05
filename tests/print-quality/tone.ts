import assert from 'node:assert/strict';
import { enhance, type RGBAImage } from '../../src/lib/imageproc';
import { DEFAULT_ADJUST } from '../../src/lib/types';

const WIDTH = 600;
const HEIGHT = 440;
const STROKE_WIDTHS = [1, 2, 3, 6, 12];

function fixture(noisy = false): RGBAImage {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      // Deterministic low-frequency lighting plus scanner/sensor noise.
      const paper = noisy ? Math.round(212 + 24 * x / WIDTH + (x * 13 + y * 7) % 7 - 3) : 225;
      data.set([paper, paper, paper, 255], (y * WIDTH + x) * 4);
    }
  }
  for (let k = 0; k < STROKE_WIDTHS.length; k++) {
    for (let y = 45 + k * 48; y < 45 + k * 48 + STROKE_WIDTHS[k]; y++) {
      for (let x = 45; x < 555; x++) {
        const p = (y * WIDTH + x) * 4;
        data.set([data[p] - 15, data[p + 1] - 15, data[p + 2] - 15, 255], p);
      }
    }
  }
  const stamps: Array<[number, number[]]> = [[45, [170, 190, 220]], [220, [245, 200, 95]], [400, [180, 80, 80]]];
  for (const [left, color] of stamps) {
    for (let y = 325; y < 365; y++) {
      for (let x = left; x < left + 110; x++) data.set([...color, 255], (y * WIDTH + x) * 4);
    }
  }
  return { width: WIDTH, height: HEIGHT, data };
}

function at(image: RGBAImage, x: number, y: number): number[] {
  const p = (y * image.width + x) * 4;
  return Array.from(image.data.slice(p, p + 3));
}

/** Guard print legibility, not a particular tone-curve implementation. */
export function runToneTests(): void {
  const measurements: Array<{ filter: string; width: number; contrast: number }> = [];
  for (const filter of ['magic', 'gray'] as const) {
    const image = fixture();
    enhance(image, filter, DEFAULT_ADJUST, { resScale: WIDTH / 3508, cleanEdges: true });
    for (let k = 0; k < STROKE_WIDTHS.length; k++) {
      const y = 45 + k * 48 + Math.floor(STROKE_WIDTHS[k] / 2);
      const contrast = 255 - at(image, 300, y)[0];
      measurements.push({ filter, width: STROKE_WIDTHS[k], contrast });
      // The input has only 15 levels of contrast. It must gain printable
      // contrast even in the flat middle of a broad, pale character stroke.
      assert.ok(contrast >= 35, `${filter}: erased ${STROKE_WIDTHS[k]}px pale stroke (${contrast})`);
    }
    assert.ok(Math.min(...at(image, 300, 20)) >= 250, `${filter}: paper should remain white`);
  }

  const image = fixture();
  enhance(image, 'magic', DEFAULT_ADJUST, { resScale: WIDTH / 3508, cleanEdges: true });
  const blue = at(image, 100, 345), gold = at(image, 270, 345), red = at(image, 450, 345);
  assert.ok(blue[2] - blue[0] > 35 && blue[2] > blue[1], 'Blue stamp became neutral');
  assert.ok(gold[0] > gold[1] && gold[1] > gold[2] && gold[0] - gold[2] > 35, 'Gold annotation lost its color');
  assert.ok(red[0] > red[1] + 35 && red[0] > red[2] + 35, 'Red stamp became neutral');

  // Warm paper under a strong but smooth lighting gradient should turn
  // neutral without desaturating a yellow annotation on top of it.
  const warm: RGBAImage = { width: 240, height: 240, data: new Uint8ClampedArray(240 * 240 * 4) };
  for (let y = 0; y < warm.height; y++) {
    for (let x = 0; x < warm.width; x++) {
      const color = x > 60 && x < 180 && y > 90 && y < 110 ? [245, 200, 95] : [235, 231, 220];
      warm.data.set([...color.map(c => c * (.75 + x / 960)), 255], (y * warm.width + x) * 4);
    }
  }
  enhance(warm, 'magic', DEFAULT_ADJUST, { resScale: 1, cleanEdges: true });
  assert.ok(Math.min(...at(warm, 120, 60)) >= 245, 'Warm paper became gray or yellow');
  const yellow = at(warm, 120, 100);
  assert.ok(yellow[0] > yellow[1] && yellow[1] > yellow[2] && yellow[0] - yellow[2] > 35, 'Yellow annotation lost its color on warm paper');

  const noise = fixture(true);
  enhance(noise, 'magic', DEFAULT_ADJUST, { resScale: WIDTH / 3508, cleanEdges: true });
  let paperTotal = 0, paperSamples = 0;
  for (let y = 20; y < 30; y++) {
    for (let x = 45; x < 555; x++) {
      paperTotal += at(noise, x, y)[0];
      paperSamples++;
    }
  }
  assert.ok(paperTotal / paperSamples > 245, `Noise/lighting turned the paper gray: ${paperTotal / paperSamples}`);
  for (let k = 0; k < STROKE_WIDTHS.length; k++) {
    const y = 45 + k * 48 + Math.floor(STROKE_WIDTHS[k] / 2);
    for (const x of [100, 300, 500]) {
      assert.ok(255 - at(noise, x, y)[0] >= 25, `Pale stroke lost under uneven lighting (${x}, ${STROKE_WIDTHS[k]}px)`);
    }
  }

  // Edge cleaning may whiten paper but must never erase intentional ink that
  // reaches the edge, including faint ink and colored stamps/rules.
  const edge: RGBAImage = { width: 1200, height: 1600, data: new Uint8ClampedArray(1200 * 1600 * 4).fill(255) };
  const edgeColors: Array<[number, number[]]> = [[100, [0, 0, 0]], [450, [210, 210, 210]], [800, [170, 190, 220]]];
  for (const [left, color] of edgeColors) {
    for (let y = 0; y < 12; y++) {
      for (let x = left; x < left + 250; x++) edge.data.set([...color, 255], (y * edge.width + x) * 4);
    }
  }
  const unclean = { ...edge, data: edge.data.slice() };
  enhance(unclean, 'magic', DEFAULT_ADJUST, { resScale: 1600 / 3508, cleanEdges: false });
  enhance(edge, 'magic', DEFAULT_ADJUST, { resScale: 1600 / 3508, cleanEdges: true });
  for (const x of [200, 550, 900]) {
    for (const y of [0, 1, 5, 11]) assert.deepEqual(at(edge, x, y), at(unclean, x, y), `Edge ink changed at ${x}, ${y}`);
  }

  const bw = fixture();
  // Slightly stronger ink than the pale-gray fixture, formerly erased by
  // the global B&W cutoff even though it has 35 levels of input contrast.
  for (let k = 0; k < STROKE_WIDTHS.length; k++) {
    for (let y = 45 + k * 48; y < 45 + k * 48 + STROKE_WIDTHS[k]; y++) {
      for (let x = 45; x < 555; x++) bw.data.set([190, 190, 190, 255], (y * WIDTH + x) * 4);
    }
  }
  enhance(bw, 'bw', DEFAULT_ADJUST, { resScale: WIDTH / 3508, cleanEdges: true });
  for (let k = 0; k < STROKE_WIDTHS.length; k++) {
    const y = 45 + k * 48 + Math.floor(STROKE_WIDTHS[k] / 2);
    const contrast = 255 - at(bw, 300, y)[0];
    measurements.push({ filter: 'bw', width: STROKE_WIDTHS[k], contrast });
    assert.ok(contrast >= 120, `B&W erased ${STROKE_WIDTHS[k]}px gray text (${contrast})`);
  }
  const bwPaper = fixture(true);
  enhance(bwPaper, 'bw', DEFAULT_ADJUST, { resScale: WIDTH / 3508, cleanEdges: true });
  let bwPaperTotal = 0;
  for (let y = 20; y < 30; y++) {
    for (let x = 45; x < 555; x++) bwPaperTotal += at(bwPaper, x, y)[0];
  }
  assert.ok(bwPaperTotal / paperSamples >= 250, 'B&W paper/noise became ink');

  // The new paper and border logic must leave invert's exact complement
  // alone, including colored pixels and alpha at the image boundary.
  const inverted: RGBAImage = { width: 3, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 25, 100, 220, 128]) };
  enhance(inverted, 'invert', { ...DEFAULT_ADJUST, sharpness: 0 }, { resScale: 1, cleanEdges: true });
  assert.deepEqual(Array.from(inverted.data), [255, 255, 255, 255, 0, 0, 0, 255, 230, 155, 35, 128]);
  console.table(measurements);
  console.log('Tone quality:', { blue, gold, red, paperMean: Math.round(paperTotal / paperSamples), bwPaperMean: Math.round(bwPaperTotal / paperSamples) });
}
