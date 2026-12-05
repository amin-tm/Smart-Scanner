/**
 * Set the print density of a canvas-generated JPEG without decoding or
 * recompressing its pixels. Density describes its default physical print size;
 * it does not add image detail or change the encoded pixel dimensions.
 */
export function setJpegDensityBytes(bytes: Uint8Array, dpi = 300): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(dpi) || dpi < 1 || dpi > 0xffff) {
    throw new RangeError('JPEG density must be an integer between 1 and 65535 DPI.');
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Cannot set density: the image is not a JPEG.');
  }

  const jfifPayloads: number[] = [];
  let at = 2;
  let headerEnded = false;
  while (at < bytes.length) {
    if (bytes[at++] !== 0xff) throw new Error('Invalid JPEG marker.');
    // JPEG permits fill bytes between marker segments.
    while (at < bytes.length && bytes[at] === 0xff) at++;
    if (at >= bytes.length) throw new Error('Truncated JPEG marker.');
    const marker = bytes[at++];
    if (marker === 0x00 || marker === 0xd8) throw new Error('Invalid JPEG marker.');
    if (marker === 0xd9) {
      headerEnded = true;
      break;
    }
    // TEM and restart markers do not carry a length field.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (at + 2 > bytes.length) throw new Error('Truncated JPEG segment.');
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (length < 2 || at + length > bytes.length) throw new Error('Invalid JPEG segment length.');
    if (marker === 0xda) {
      // Entropy-coded data uses different escaping rules. Leave it untouched.
      headerEnded = true;
      break;
    }

    const payload = at + 2;
    if (
      marker === 0xe0 && length >= 7 &&
      bytes[payload] === 0x4a && bytes[payload + 1] === 0x46 &&
      bytes[payload + 2] === 0x49 && bytes[payload + 3] === 0x46 &&
      bytes[payload + 4] === 0
    ) {
      if (length < 16 || length < 16 + 3 * bytes[payload + 12] * bytes[payload + 13]) {
        throw new Error('Truncated JPEG JFIF segment.');
      }
      jfifPayloads.push(payload);
    }
    at += length;
  }
  if (!headerEnded) throw new Error('Truncated JPEG header.');

  if (jfifPayloads.length) {
    const result = new Uint8Array(bytes);
    for (const payload of jfifPayloads) {
      result[payload + 7] = 1; // Dots per inch.
      result[payload + 8] = result[payload + 10] = dpi >>> 8;
      result[payload + 9] = result[payload + 11] = dpi & 0xff;
    }
    return result;
  }

  // JFIF 1.02, inch units, no thumbnail. The segment length includes its own
  // two length bytes, but excludes the FF E0 marker itself.
  const jfif = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x02, 0x01, dpi >>> 8, dpi & 0xff, dpi >>> 8, dpi & 0xff, 0x00, 0x00,
  ]);
  const result = new Uint8Array(bytes.length + jfif.length);
  result.set(bytes.subarray(0, 2));
  result.set(jfif, 2);
  result.set(bytes.subarray(2), 2 + jfif.length);
  return result;
}

export async function setJpegDensity(blob: Blob, dpi = 300): Promise<Blob> {
  const bytes = setJpegDensityBytes(new Uint8Array(await blob.arrayBuffer()), dpi);
  return new Blob([bytes], { type: 'image/jpeg' });
}
