import { useEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  Check,
  Crop,
  Eye,
  Maximize2,
  RotateCcw,
  RotateCw,
  ScanLine,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
  Palette,
  Layers,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import CropEditor from './CropEditor';
import { createPortal } from 'react-dom';
import { cx } from './ui';
import { displayOf } from '../lib/useScanner';
import { faNum } from '../lib/storage';
import { FULL_QUAD, FILTERS, type Page, type Quad } from '../lib/types';

function Tool({
  icon,
  label,
  active,
  danger,
  motion,
  className,
  children,
  ...rest
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  danger?: boolean;
  motion?: 'crop' | 'rotate-left' | 'rotate-right' | 'eye' | 'zoom' | 'trash' | 'undo' | 'wand' | 'full' | 'confirm';
  children?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cx(
        'btn stage-tool',
        active && 'btn-active',
        danger && 'stage-tool-danger',
        children !== undefined && 'has-label',
        className,
      )}
      aria-label={label}
      aria-pressed={active}
      data-tooltip={label}
      data-motion={motion}
      {...rest}
    >
      {icon}
      {children !== undefined && <span className="tool-label">{children}</span>}
    </button>
  );
}

export default function Stage({
  page,
  crop,
  setCrop,
  pageIndex,
  totalPages,
  onRetryPreview,
  onQuad,
  onRotate,
  onDelete,
  onOpenFilters,
  onOpenPages,
  onPrevious,
  onNext,
  onCancelCrop,
  cropCount = 0,
  interactionBlocked = false,
}: {
  page: Page;
  crop: boolean;
  setCrop: (v: boolean) => void;
  pageIndex: number;
  totalPages: number;
  onRetryPreview: () => void;
  onQuad: (q: Quad) => void;
  onRotate: (dir: 1 | -1) => void;
  onDelete: () => void;
  onOpenFilters: () => void;
  onOpenPages: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onCancelCrop: () => void;
  cropCount?: number;
  interactionBlocked?: boolean;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compare, setCompare] = useState(false);
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ambientRef = useRef<HTMLCanvasElement>(null);

  const constrainPan = (next: { x: number; y: number }, scale = zoom) => {
    const image = boxRef.current?.querySelector('img');
    if (scale <= 1 || !image) return { x: 0, y: 0 };
    const x = image.clientWidth * (scale - 1) / 2;
    const y = image.clientHeight * (scale - 1) / 2;
    return { x: Math.max(-x, Math.min(x, next.x)), y: Math.max(-y, Math.min(y, next.y)) };
  };
  const setScale = (scale: number) => {
    setPan(current => constrainPan(current, scale));
    setZoom(scale);
  };
  useEffect(() => { setPan(current => constrainPan(current)); }, [zoom]);
  useEffect(() => {
    if (interactionBlocked) { setCompare(false); dragRef.current = null; }
  }, [interactionBlocked]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setCompare(false);
  }, [page.id, crop]);

  const d = displayOf(page);
  const ready = page.status === 'ready';
  const ambientUrl = crop || compare ? page.srcUrl : d && !d.stale ? d.url : undefined;
  useEffect(() => {
    const canvas = ambientRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!ambientUrl) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled) context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = ambientUrl;
    return () => { cancelled = true; image.onload = null; };
  }, [ambientUrl, ready]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || crop) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => {
        const nz = Math.min(5, Math.max(1, z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        if (nz === 1) setPan({ x: 0, y: 0 });
        return nz;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [crop, ready]);

  const down = (e: RPointerEvent) => {
    if (zoom <= 1 || interactionBlocked || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const move = (e: RPointerEvent) => {
    const s = dragRef.current;
    if (s) setPan(constrainPan({ x: s.px + e.clientX - s.x, y: s.py + e.clientY - s.y }));
  };
  const up = () => (dragRef.current = null);

  if (!ready) {
    return (
      <div className="checker relative flex h-full items-center justify-center overflow-hidden p-5">
        {page.status === 'error' ? (
          <div className="a-fade-up text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300">
              <ScanLine className="h-7 w-7" />
            </div>
            <p className="font-semibold text-rose-200 whitespace-nowrap">این فایل پردازش نشد</p>
            <p className="mt-1 text-xs text-muted whitespace-nowrap">{page.error}</p>
            <button className="btn mt-4 whitespace-nowrap" onClick={onDelete}>
              <Trash2 className="h-4 w-4" /> حذف
            </button>
          </div>
        ) : (
          <div className="snap-import-preview">
            <div className={`snap-processing snap-glass-loading${pageIndex === 0 ? ' snap-first-import' : ''}`} role="status">
              {pageIndex === 0 && <div className="snap-processing-icon" aria-hidden="true"><ScanLine size={32} /><i /></div>}
              <div><ScanLine className="stage-scan-indicator size-4" aria-hidden="true" /> در حال پردازش سند</div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const curFilterLabel = FILTERS.find((f) => f.id === page.filter)?.label || 'فیلتر';

  return (
    <div className="desktop-stage relative h-full overflow-hidden rounded-2xl border border-white/10">
      {document.querySelector('.work-grid') && createPortal(
        <canvas ref={ambientRef} width={32} height={32} className="stage-ambient" aria-hidden="true" />,
        document.querySelector('.work-grid')!,
      )}
      <div className="desktop-toolbar">
        <div className="desktop-tool-group" data-mode={crop ? 'crop' : 'edit'} role="group" aria-label={crop ? 'ابزارهای برش' : 'ابزارهای صفحه'}>
          {crop ? (
            <>
              <span className="stage-crop-context"><Crop size={14} aria-hidden="true" /> بررسی برش‌ها</span>
              <span className="stage-tool-divider" aria-hidden="true" />
              <div className="stage-tool-cluster stage-cluster-edit" role="group" aria-label="تنظیم محدودهٔ برش">
                <Tool
                  icon={<Wand2 className="h-4 w-4 text-accent-soft" />}
                  label="تشخیص خودکار لبه"
                  motion="wand"
                  onClick={() => page.autoQuad && onQuad(page.autoQuad)}
                  disabled={!page.autoQuad}
                >خودکار</Tool>
                <Tool
                  icon={<Maximize2 className="h-4 w-4" />}
                  label="تمام تصویر"
                  motion="full"
                  onClick={() => onQuad(FULL_QUAD)}
                >تمام تصویر</Tool>
              </div>
              <span className="stage-tool-divider" aria-hidden="true" />
              <div className="stage-tool-cluster stage-cluster-crop-actions" role="group" aria-label="ثبت یا لغو برش‌ها">
                <Tool icon={<X className="h-4 w-4" />} label="لغو برش‌ها" className="stage-tool-cancel" onClick={onCancelCrop}>انصراف</Tool>
                <Tool icon={<Check className="h-4 w-4" strokeWidth={3} />}
                  label="تأیید برش" className="stage-tool-confirm" title={cropCount ? `ثبت برش ${faNum(cropCount)} صفحه` : 'پایان بررسی برش‌ها'} motion="confirm" onClick={() => setCrop(false)}>ثبت برش‌ها</Tool>
              </div>
            </>
          ) : (
            <>
              <div className="stage-tool-cluster stage-cluster-edit" role="group" aria-label="برش و چرخش صفحه">
                <Tool
                  icon={<Crop className="h-4 w-4" />}
                  label="برش لبه‌ها"
                  motion="crop"
                  onClick={() => setCrop(true)}
                >برش</Tool>
                <Tool icon={<RotateCcw className="h-4 w-4" />} label="چرخش چپ" motion="rotate-left" onClick={() => onRotate(-1)} />
                <Tool icon={<RotateCw className="h-4 w-4" />} label="چرخش راست" motion="rotate-right" onClick={() => onRotate(1)} />
                <Tool
                  icon={<Palette className="h-4 w-4 text-accent-soft" />}
                  label="فیلتر و رنگ جادویی"
                  title={`فیلتر: ${curFilterLabel}`}
                  onClick={onOpenFilters}
                  className="work-compact-filter"
                />
                <Tool icon={<Layers className="h-4 w-4 text-accent-soft" />} label="لیست و مدیریت صفحات" className="work-compact-pages" onClick={onOpenPages} />
              </div>
              <span className="stage-tool-divider" aria-hidden="true" />
              <div className="stage-tool-cluster stage-cluster-compare" role="group" aria-label="مقایسهٔ تصویر">
                <Tool
                  icon={<Eye className="h-4 w-4" />}
                  label="نگه‌دارید برای دیدن اصلی"
                  motion="eye"
                  active={compare}
                  onPointerDown={() => setCompare(true)}
                  onPointerUp={() => setCompare(false)}
                  onPointerLeave={() => setCompare(false)}
                  onPointerCancel={() => setCompare(false)}
                  onBlur={() => setCompare(false)}
                  onKeyDown={event => {
                    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); setCompare(true); }
                  }}
                  onKeyUp={event => {
                    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); setCompare(false); }
                  }}
                >مقایسه</Tool>
              </div>
              <span className="stage-tool-divider" aria-hidden="true" />
              <div className="stage-tool-cluster stage-cluster-view" role="group" aria-label="نمایش صفحه">
                <Tool icon={<ZoomOut className="h-4 w-4" />} label="کوچک‌نمایی" motion="zoom" onClick={() => setScale(Math.max(1, zoom / 1.35))} disabled={zoom <= 1} />
                <Tool icon={<Maximize2 className="h-4 w-4" />} label="متناسب با صفحه" className="stage-tool-fit" motion="full"
                  title="نمایش متناسب با صفحه · زوم نسبت به این اندازه" onClick={() => setScale(1)}>
                  {zoom === 1 ? 'متناسب' : <bdi dir="ltr">{faNum(Number(zoom.toFixed(2)))}×</bdi>}
                </Tool>
                <Tool icon={<ZoomIn className="h-4 w-4" />} label="بزرگ‌نمایی" motion="zoom" onClick={() => setScale(Math.min(5, zoom * 1.35))} />
              </div>
              <span className="stage-tool-divider" aria-hidden="true" />
              <div className="stage-tool-cluster stage-cluster-danger" role="group" aria-label="حذف صفحه">
                <Tool icon={<Trash2 className="h-4 w-4" />} label="حذف صفحه" motion="trash" onClick={onDelete} danger />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="desktop-canvas">
        {totalPages <= 1 && <span className="stage-page-number">صفحهٔ {faNum(pageIndex + 1)}</span>}
        {page.autoCropPending && !compare && (
          <div className="snap-processing stage-processing snap-glass-loading" role="status">
            <div><ScanLine className="stage-scan-indicator size-4" aria-hidden="true" /> در حال پردازش سند</div>
          </div>
        )}
      {crop ? (
        <CropEditor page={page} onCommit={onQuad} blocked={interactionBlocked} />
      ) : (
        <div
          ref={boxRef}
          className="checker absolute inset-0 flex items-center justify-center overflow-hidden p-4 sm:p-6"
          style={{ cursor: zoom > 1 ? 'grab' : 'zoom-in' }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onDoubleClick={() => {
            setZoom((z) => (z > 1 ? 1 : 2.5));
            setPan({ x: 0, y: 0 });
          }}
        >
          {d && (!d.stale || compare) && (
            <img
              key={compare ? 'orig' : 'out'}
              src={compare && page.srcUrl ? page.srcUrl : d.url}
              alt=""
              draggable={false}
              className="a-fade-in paper-shadow max-h-full max-w-full select-none rounded-[3px] bg-white object-contain"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transition: dragRef.current ? 'none' : 'transform .18s ease-out',
                opacity: d.stale && !compare ? 0.85 : 1,
              }}
            />
          )}
          {!compare && !page.autoCropPending && (d?.stale || !d) && (
            <div className="snap-processing stage-processing snap-glass-loading" role="status">
              <div>
                {page.previewErrorRev === page.rev ? (
                  <button type="button" onClick={onRetryPreview}>پیش‌نمایش آماده نشد · تلاش دوباره</button>
                ) : <><ScanLine className="stage-scan-indicator size-4" aria-hidden="true" /> در حال به‌روزرسانی</>}
              </div>
            </div>
          )}
          {compare && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/70 border border-white/20 px-4 py-1.5 text-xs text-white backdrop-blur whitespace-nowrap">
              عکس اولیه (بدون فیلتر و پرسپکتیو)
            </div>
          )}
        </div>
      )}

      </div>
      {totalPages > 1 && <div className="stage-page-navigation" role="group" aria-label="جابجایی بین صفحات">
        <button type="button" aria-label="صفحهٔ قبلی" title="صفحهٔ قبلی · ↑" disabled={!onPrevious} onClick={onPrevious}><ChevronRight size={17} /></button>
        <span>{faNum(pageIndex + 1)} <small>از {faNum(totalPages)}</small></span>
        <button type="button" aria-label="صفحهٔ بعدی" title="صفحهٔ بعدی · ↓" disabled={!onNext} onClick={onNext}><ChevronLeft size={17} /></button>
      </div>}
      {crop && (
        <div className="desktop-crop-help">
          <div className="a-fade-up rounded-full bg-ink-2/85 border border-white/15 px-4 py-1.5 text-xs text-paper backdrop-blur text-center">
            {cropCount > 0 && <strong>{faNum(cropCount)} برش آمادهٔ ثبت · </strong>} Alt + کشیدن ضلع: برش از دو طرف
          </div>
        </div>
      )}
    </div>
  );
}
