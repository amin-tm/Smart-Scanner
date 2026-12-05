import { heicTo } from 'heic-to/next';

// Keep the decoded original for later crops/print exports. Shrinking it here
// permanently loses text detail, even if a higher export quality is selected.
const MAX_SOURCE_PIXELS = 64_000_000;
const MAX_SOURCE_SIDE = 16_384;

self.onmessage = async (event: MessageEvent<Blob>) => {
  let bitmap: ImageBitmap | undefined;
  let canvas: OffscreenCanvas | undefined;
  try {
    const start = performance.now();
    try {
      bitmap = await createImageBitmap(event.data);
    } catch {
      bitmap = await heicTo({ blob: event.data, type: 'bitmap' });
    }
    if (bitmap.width * bitmap.height > MAX_SOURCE_PIXELS || Math.max(bitmap.width, bitmap.height) > MAX_SOURCE_SIDE) {
      throw new Error('HEIC source exceeds the safe canvas size');
    }
    canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // PNG is an internal, lossless editing source; final photo exports remain
    // JPEG. Avoid a lossy HEIC -> JPEG -> processed JPEG generation.
    const image = await canvas.convertToBlob({ type: 'image/png' });
    self.postMessage({ image, width: canvas.width, height: canvas.height, ms: Math.round(performance.now() - start) });
  } catch {
    self.postMessage({ error: 'خواندن تصویر HEIC ممکن نشد. فایل را بررسی کنید.' });
  } finally {
    bitmap?.close();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
};

// The caller starts its decode timer only after the worker script has loaded.
self.postMessage({ ready: true });
