import * as pdfjsLib from 'pdfjs-dist';
import workerCode from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';

let configured = false;

function configure() {
  if (configured) return;
  const polyfill =
    "if(typeof Promise.withResolvers!=='function'){Promise.withResolvers=function(){var a,b;var p=new Promise(function(r,j){a=r;b=j});return{promise:p,resolve:a,reject:b}}}\n";
  const blob = new Blob([polyfill, workerCode], { type: 'text/javascript' });
  pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
  configured = true;
}

export interface PdfPageImage {
  blob: Blob;
  width: number;
  height: number;
  name: string;
}

const MAX_PAGE_PIXELS = 36_000_000;
const MAX_PAGE_SIDE = 8400;

/** Rasterize once to a lossless editing source, retaining at least 300 DPI
 * where the bounded canvas size permits. Export quality can change later. */
export async function renderPdf(
  file: File,
  onPage: (img: PdfPageImage, index: number, total: number) => void,
  dpi = 300,
  shouldContinue = () => true,
): Promise<number> {
  configure();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
  const total = pdf.numPages;
  const base = file.name.replace(/\.pdf$/i, '');
  try {
    for (let i = 1; i <= total && shouldContinue(); i++) {
      const page = await pdf.getPage(i);
      const canvas = document.createElement('canvas');
      try {
        const vp1 = page.getViewport({ scale: 1 });
        const requestedDpi = Number.isFinite(dpi) ? Math.max(300, dpi) : 300;
        let scale = Math.min(
          requestedDpi / 72,
          MAX_PAGE_SIDE / Math.max(vp1.width, vp1.height),
          Math.sqrt(MAX_PAGE_PIXELS / (vp1.width * vp1.height)),
        );
        let vp = page.getViewport({ scale });
        const pixels = Math.ceil(vp.width) * Math.ceil(vp.height);
        // Account for rounding both canvas dimensions up, without clipping
        // even a fraction of the source page at its right/bottom edges.
        if (pixels > MAX_PAGE_PIXELS) {
          scale *= Math.sqrt((MAX_PAGE_PIXELS - 2 * MAX_PAGE_SIDE) / pixels);
          vp = page.getViewport({ scale });
        }
        canvas.width = Math.ceil(vp.width);
        canvas.height = Math.ceil(vp.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas unavailable');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (!shouldContinue()) break;
        const blob = await new Promise<Blob>((res, rej) =>
          canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'),
        );
        if (!shouldContinue()) break;
        onPage({ blob, width: canvas.width, height: canvas.height, name: `${base} - صفحه ${i}` }, i, total);
      } finally {
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  } finally {
    await pdf.destroy();
  }
  return total;
}
