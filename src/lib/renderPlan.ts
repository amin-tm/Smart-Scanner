import { clamp, planOutput } from './imageproc';
import { MAX_PRINT_PIXELS, MAX_SOURCE_PIXELS } from './printQuality';
import type { Quad } from './types';

/** Plan in original pixels first, then isolate the source region needed by the crop. */
export function planFinalRender(
  width: number, height: number, quad: Quad, rotation: number,
  maxOut: number, srcMax: number, upscale = false,
) {
  const q = quad.map(p => ({ x: p.x * width, y: p.y * height })) as Quad;
  const output = planOutput(q, width, height, rotation, maxOut, upscale);
  const outputScale = Math.min(1, Math.sqrt(MAX_PRINT_PIXELS / (output.outW * output.outH)));
  const outW = Math.max(8, Math.floor(output.outW * outputScale));
  const outH = Math.max(8, Math.floor(output.outH * outputScale));

  // Two pixels of support for Catmull-Rom. Cropping here avoids throwing away
  // fine text when the sheet occupies only a small part of a large photograph.
  const x = clamp(Math.floor(Math.min(...q.map(p => p.x))) - 2, 0, width - 1);
  const y = clamp(Math.floor(Math.min(...q.map(p => p.y))) - 2, 0, height - 1);
  const right = clamp(Math.ceil(Math.max(...q.map(p => p.x))) + 2, x + 1, width);
  const bottom = clamp(Math.ceil(Math.max(...q.map(p => p.y))) + 2, y + 1, height);
  const cropW = right - x;
  const cropH = bottom - y;
  const scale = Math.min(1, srcMax / Math.max(cropW, cropH), Math.sqrt(MAX_SOURCE_PIXELS / (cropW * cropH)));
  const sampleW = Math.max(1, Math.round(cropW * scale));
  const sampleH = Math.max(1, Math.round(cropH * scale));
  return {
    outW, outH, x, y, cropW, cropH, sampleW, sampleH,
    quad: output.quad.map(p => ({ x: (p.x - x) * sampleW / cropW, y: (p.y - y) * sampleH / cropH })) as Quad,
  };
}
