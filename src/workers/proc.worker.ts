import {
  REF_LONG,
  enhance,
  estimateBackground,
  needsBackground,
  planOutput,
  warpPerspective,
  type Background,
  type RGBAImage,
} from '../lib/imageproc';
import { DEFAULT_ADJUST } from '../lib/types';
import { planFinalRender } from '../lib/renderPlan';
import { printDensity } from '../lib/printQuality';
import { setJpegDensity } from '../lib/jpegDensity';
import type { FilterId, ProcessMsg, ProcessResult, Quad } from '../lib/types';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ProcessMsg>) => void) | null;
  postMessage: (msg: unknown) => void;
};

/* ---------- small LRU caches (interactive worker only) ---------- */
const srcCache = new Map<string, RGBAImage>();
const warpCache = new Map<string, { img: RGBAImage; bg: Background | null }>();

function lruGet<T>(m: Map<string, T>, k: string): T | undefined {
  const v = m.get(k);
  if (v !== undefined) {
    m.delete(k);
    m.set(k, v);
  }
  return v;
}
function lruSet<T>(m: Map<string, T>, k: string, v: T, max: number) {
  m.delete(k);
  m.set(k, v);
  while (m.size > max) {
    const first = m.keys().next().value;
    if (first === undefined) break;
    m.delete(first);
  }
}

/* ---------- helpers ---------- */
function drawScaled(src: ImageBitmap, w: number, h: number, willRead: boolean) {
  const oc = new OffscreenCanvas(w, h);
  const c = oc.getContext('2d', willRead ? { willReadFrequently: true } : undefined) as OffscreenCanvasRenderingContext2D;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, w, h);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(src, 0, 0, w, h);
  return { oc, c };
}

function bitmapToImage(src: ImageBitmap, w: number, h: number): RGBAImage {
  const { c, oc } = drawScaled(src, w, h, true);
  const id = c.getImageData(0, 0, w, h);
  oc.width = oc.height = 1;
  return { data: id.data, width: w, height: h };
}

function fitSize(w: number, h: number, maxDim: number) {
  const sc = Math.min(1, maxDim / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * sc)), h: Math.max(1, Math.round(h * sc)), sc };
}

async function encodeImage(img: RGBAImage, quality: number, dpi?: number): Promise<Blob> {
  const oc = new OffscreenCanvas(img.width, img.height);
  const c = oc.getContext('2d') as OffscreenCanvasRenderingContext2D;
  c.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
  const jpeg = await oc.convertToBlob({ type: 'image/jpeg', quality });
  oc.width = oc.height = 1;
  return dpi ? setJpegDensity(jpeg, dpi) : jpeg;
}

function downscaleImage(img: RGBAImage, maxDim: number): RGBAImage {
  const { w, h } = fitSize(img.width, img.height, maxDim);
  const a = new OffscreenCanvas(img.width, img.height);
  (a.getContext('2d') as OffscreenCanvasRenderingContext2D).putImageData(
    new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height),
    0,
    0,
  );
  const b = new OffscreenCanvas(w, h);
  const c = b.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(a, 0, 0, w, h);
  const id = c.getImageData(0, 0, w, h);
  a.width = a.height = b.width = b.height = 1;
  return { data: id.data, width: w, height: h };
}

function toPx(q: Quad, W: number, H: number): Quad {
  return q.map((p) => ({ x: p.x * W, y: p.y * H })) as Quad;
}

/* ---------- the whole pipeline for one page ---------- */
async function process(m: ProcessMsg): Promise<ProcessResult> {
  const T0 = performance.now();
  const tm: Record<string, number> = {};
  let tl = T0;
  const lap = (k: string) => {
    const n = performance.now();
    tm[k] = Math.round(n - tl);
    tl = n;
  };
  const ck = `${m.id}@${m.srcMax}`;
  let src = m.cache ? lruGet(srcCache, ck) : undefined;
  let plan: ReturnType<typeof planOutput> | undefined;
  let direct: RGBAImage | undefined;
  if (!src) {
    const bitmap = await createImageBitmap(m.blob);
    try {
      if (m.cache) {
        const { w, h } = fitSize(bitmap.width, bitmap.height, m.srcMax);
        src = bitmapToImage(bitmap, w, h);
        lruSet(srcCache, ck, src, 3);
      } else {
        // Final size is calculated from the original, never from a preview or
        // a downscaled whole photograph. Reduce only the selected source area.
        const region = planFinalRender(bitmap.width, bitmap.height, m.quad, m.rotation, m.maxOut, m.srcMax, m.upscale);
        const q = m.quad;
        const rectangular = Math.abs(q[0].y - q[1].y) < 1e-8 && Math.abs(q[1].x - q[2].x) < 1e-8 &&
          Math.abs(q[2].y - q[3].y) < 1e-8 && Math.abs(q[3].x - q[0].x) < 1e-8 &&
          q[1].x > q[0].x && q[3].y > q[0].y;
        const oc = new OffscreenCanvas(rectangular ? region.outW : region.sampleW, rectangular ? region.outH : region.sampleH);
        const c = oc.getContext('2d', { willReadFrequently: true })!;
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, oc.width, oc.height);
        c.imageSmoothingQuality = 'high';
        if (rectangular) {
          // A rectangular crop needs no projective warp. Let the browser use
          // its antialiasing filter once; a fixed bicubic kernel aliases tiny
          // text/rules when a large original is substantially reduced.
          const k = ((m.rotation % 4) + 4) % 4;
          const w = k % 2 ? region.outH : region.outW;
          const h = k % 2 ? region.outW : region.outH;
          c.translate(oc.width / 2, oc.height / 2);
          c.rotate(k * Math.PI / 2);
          c.drawImage(bitmap, q[0].x * bitmap.width, q[0].y * bitmap.height,
            (q[1].x - q[0].x) * bitmap.width, (q[3].y - q[0].y) * bitmap.height, -w / 2, -h / 2, w, h);
        } else {
          c.drawImage(bitmap, region.x, region.y, region.cropW, region.cropH, 0, 0, region.sampleW, region.sampleH);
        }
        src = { data: c.getImageData(0, 0, oc.width, oc.height).data, width: oc.width, height: oc.height };
        if (rectangular) direct = src;
        oc.width = oc.height = 1;
        plan = region;
      }
    } finally {
      bitmap.close();
    }
  }

  lap('decode');
  const W = src.width;
  const H = src.height;
  const quad = m.quad;
  /* ----- perspective correction ----- */
  plan ??= planOutput(toPx(quad, W, H), W, H, m.rotation, m.maxOut, m.upscale ?? false);
  const { outW, outH } = plan;
  const wkey = `${ck}|${plan.quad.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(';')}|${outW}x${outH}|${m.bicubic ? 'c' : 'l'}`;
  let entry = m.cache ? lruGet(warpCache, wkey) : undefined;
  if (!entry) {
    entry = { img: direct ?? warpPerspective(src, plan.quad, outW, outH, !m.bicubic), bg: null };
    if (m.cache) lruSet(warpCache, wkey, entry, 2);
  }
  src = undefined;

  lap('warp');
  /* ----- tiny filter thumbnails of the current crop ----- */
  let thumbs: { filter: FilterId; blob: Blob }[] | undefined;
  if (m.thumbs.length) {
    const small = downscaleImage(entry.img, 300);
    const sbg = estimateBackground(small);
    thumbs = [];
    for (const fid of m.thumbs) {
      const t: RGBAImage = { data: new Uint8ClampedArray(small.data), width: small.width, height: small.height };
      enhance(t, fid, DEFAULT_ADJUST, {
        resScale: Math.max(small.width, small.height) / REF_LONG,
        cleanEdges: m.cleanEdges,
        bg: needsBackground(fid) ? sbg : null,
      });
      thumbs.push({ filter: fid, blob: await encodeImage(t, 0.8) });
    }
  }

  lap('thumbs');
  /* ----- filter + adjustments ----- */
  if (needsBackground(m.filter) && !entry.bg) entry.bg = estimateBackground(entry.img);
  const work: RGBAImage = {
    data: m.cache ? new Uint8ClampedArray(entry.img.data) : entry.img.data,
    width: outW,
    height: outH,
  };
  enhance(work, m.filter, m.adjust, {
    resScale: Math.max(outW, outH) / REF_LONG,
    cleanEdges: m.cleanEdges,
    bg: entry.bg,
  });
  lap('enhance');
  const out = await encodeImage(work, m.jpeg, m.printSize ? printDensity(outW, outH, m.printSize) : undefined);
  lap('encode');
  tm.total = Math.round(performance.now() - T0);
  return { out, outW, outH, thumbs, timing: tm };
}

scope.onmessage = async (e: MessageEvent<ProcessMsg>) => {
  try {
    const result = await process(e.data);
    scope.postMessage({ ok: true, result });
  } catch (err) {
    scope.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
