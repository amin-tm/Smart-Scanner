import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { setJpegDensity, setJpegDensityBytes } from '../../src/lib/jpegDensity';

function density(bytes: Uint8Array) {
  assert.deepEqual([...bytes.subarray(2, 11)], [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0]);
  return { units: bytes[13], x: (bytes[14] << 8) | bytes[15], y: (bytes[16] << 8) | bytes[17] };
}

function scanAndFrame(bytes: Uint8Array) {
  let at = 2;
  const preserved: Uint8Array[] = [];
  while (at < bytes.length) {
    const start = at;
    assert.equal(bytes[at++], 0xff);
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (marker === 0xda || marker === 0xd9) {
      preserved.push(bytes.slice(start));
      break;
    }
    const length = (bytes[at] << 8) | bytes[at + 1];
    // The JFIF segment is the only section allowed to change.
    if (marker !== 0xe0) preserved.push(bytes.slice(start, at + length));
    at += length;
  }
  return Buffer.concat(preserved);
}

const width = 53, height = 37;
const data = new Uint8Array(width * height * 4);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    data.set([(x * 17 + y * 31) % 256, (x * 73 + y * 7) % 256, (x + y * 53) % 256, 255], offset);
  }
}
const original = new Uint8Array(jpeg.encode({ data, width, height }, 94).data);
const before = new Uint8Array(original);
const decoded = jpeg.decode(original, { useTArray: true });

for (const dpi of [300, 600]) {
  const changed = setJpegDensityBytes(original, dpi);
  assert.deepEqual(density(changed), { units: 1, x: dpi, y: dpi });
  assert.equal(changed.length, original.length, 'Updating JFIF must not grow the file.');
  assert.deepEqual(scanAndFrame(changed), scanAndFrame(original), 'Image tables and compressed scans must be unchanged.');
  const output = jpeg.decode(changed, { useTArray: true });
  assert.equal(output.width, width);
  assert.equal(output.height, height);
  assert.deepEqual(output.data, decoded.data, 'Density changes must decode to identical pixels.');
  assert.deepEqual(setJpegDensityBytes(changed, dpi), changed, 'Applying a density twice must be idempotent.');
}
assert.deepEqual(original, before, 'The caller retains ownership of the original bytes.');

// Remove the existing JFIF. Adding one must preserve every original byte after
// SOI and must remain a decodable JPEG.
const noJfif = new Uint8Array(original.length - 18);
noJfif.set(original.subarray(0, 2));
noJfif.set(original.subarray(20), 2);
const inserted = setJpegDensityBytes(noJfif, 600);
assert.deepEqual(density(inserted), { units: 1, x: 600, y: 600 });
assert.deepEqual(inserted.subarray(20), noJfif.subarray(2));
assert.deepEqual(jpeg.decode(inserted, { useTArray: true }).data, decoded.data);

// APP segments may contain FF bytes and appear before JFIF. A parser must skip
// their declared payload rather than mistake payload bytes for JPEG markers.
const application = new Uint8Array([0xff, 0xe2, 0, 8, 0xff, 0xe0, 0xff, 0xda, 12, 34]);
const prefixed = new Uint8Array(original.length + application.length);
prefixed.set(original.subarray(0, 2));
prefixed.set(application, 2);
prefixed.set(original.subarray(2), 2 + application.length);
const updatedPrefixed = setJpegDensityBytes(prefixed, 300);
assert.equal(updatedPrefixed.length, prefixed.length);
assert.deepEqual(updatedPrefixed.subarray(2, 2 + application.length), application);
assert.equal(updatedPrefixed[13 + application.length], 1);
assert.equal((updatedPrefixed[14 + application.length] << 8) | updatedPrefixed[15 + application.length], 300);
assert.deepEqual(jpeg.decode(updatedPrefixed, { useTArray: true }).data, decoded.data);

const blob = await setJpegDensity(new Blob([original]), 300);
assert.equal(blob.type, 'image/jpeg');
assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), setJpegDensityBytes(original, 300));

for (const dpi of [0, -1, 65536, 300.5, NaN, Infinity]) {
  assert.throws(() => setJpegDensityBytes(original, dpi), RangeError);
}
for (const broken of [
  new Uint8Array(),
  new Uint8Array([0xff, 0xd8, 0xff]),
  new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1]),
  new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 30, 0, 0]),
  new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 7, 0x4a, 0x46, 0x49, 0x46, 0, 0xff, 0xd9]),
]) {
  assert.throws(() => setJpegDensityBytes(broken, 300), Error);
}
console.log('JPEG density: 300/600 DPI, unchanged pixels/scans, missing JFIF, marker payloads, and malformed input passed.');
