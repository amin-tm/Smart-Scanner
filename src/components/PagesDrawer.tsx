import { useEffect, useRef, useState } from 'react';
import { Plus, X, Layers, Trash2, ArrowUp, ArrowDown, CircleAlert } from 'lucide-react';
import { faNum } from '../lib/storage';
import { cx, Spinner } from './ui';
import { useDialogFocus } from '../lib/useDialogFocus';
import { displayOf } from '../lib/useScanner';
import type { Page } from '../lib/types';

export default function PagesDrawer({
  open,
  pages,
  selId,
  onClose,
  onSelect,
  onRemove,
  onMove,
  onAdd,
  onClearAll,
}: {
  open: boolean;
  pages: Page[];
  selId: string | null;
  onClose: () => void;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onAdd: () => void;
  onClearAll: () => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const cancelClear = useRef<HTMLButtonElement>(null);
  const clearTrigger = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const [confirmClear, setConfirmClear] = useState(false);
  useDialogFocus(surface, () => confirmClear ? setConfirmClear(false) : onClose(), open);
  useEffect(() => {
    if (confirmClear) cancelClear.current?.focus();
    else if (wasConfirming.current) clearTrigger.current?.focus();
    wasConfirming.current = confirmClear;
  }, [confirmClear]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md a-fade-in"
      onMouseDown={onClose}
    >
      <div
        ref={surface}
        tabIndex={-1}
        className="glass relative flex flex-col snap-dialog snap-dialog-pages rounded-3xl border border-white/15 bg-ink-2/95 shadow-2xl shadow-black/80 overflow-hidden a-pop"
        role="dialog" aria-modal="true" aria-label="مدیریت صفحات"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-accent-soft">
              <Layers className="h-4 w-4" />
            </div>
            <div className="whitespace-nowrap font-bold text-sm text-paper">
              مدیریت صفحات سند ({faNum(pages.length)} صفحه)
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onAdd}
              className="btn btn-ghost !px-3 !py-1.5 text-xs text-accent-soft hover:text-white whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> افزودن صفحه
            </button>
            <button
              onClick={onClose}
              className="btn btn-ghost btn-icon !p-1.5 text-muted hover:text-white"
              aria-label="بستن"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Grid of pages */}
        <div className="min-h-0 overflow-y-auto p-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {pages.map((p, i) => {
              const on = p.id === selId;
              const processed = displayOf(p);
              const thumb = !p.autoCropPending && processed && !processed.stale ? processed.url : undefined;
              const processing = p.status === 'queued' || p.status === 'working' || p.autoCropPending;
              return (
                <div
                  key={p.id}
                  className={cx(
                    'group relative aspect-[3/4] rounded-2xl border overflow-hidden transition-all duration-200 bg-ink-2',
                    on
                      ? 'border-accent-soft ring-2 ring-accent-soft/40 shadow-lg shadow-brand/20'
                      : 'border-white/10 hover:border-white/30 hover:scale-[1.02]',
                  )}
                >
                  <button type="button" className="h-full w-full p-2 text-start" onClick={() => onSelect(p.id)}
                    aria-label={`باز کردن صفحهٔ ${faNum(i + 1)}`} aria-current={on ? 'page' : undefined} title={p.name}>
                    {thumb ? <img src={thumb} alt="" draggable={false} className="h-full w-full object-contain" /> : (
                      <span className="flex h-full w-full items-center justify-center text-muted">
                        {p.status === 'error' ? <CircleAlert className="size-6" aria-hidden="true" /> : processing ? <Spinner className="size-5" /> : <Layers className="size-6" aria-hidden="true" />}
                        <span className="sr-only">{p.status === 'error' ? 'خطا در خواندن فایل' : processing ? 'در حال آماده‌سازی' : 'برای دیدن پیش‌نمایش انتخاب کنید'}</span>
                      </span>
                    )}
                  </button>

                  {/* Page number badge */}
                  <div className="pointer-events-none absolute top-2 start-2 flex h-6 px-2 items-center justify-center rounded-full bg-black/75 text-white text-xs font-bold backdrop-blur">
                    {faNum(i + 1)}
                  </div>

                  {/* Controls hover overlay */}
                  <div className="absolute inset-x-0 bottom-0 p-1.5 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent opacity-90 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(p.id);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/80 text-white hover:bg-red-500 transition"
                      title="حذف صفحه"
                      aria-label={`حذف صفحهٔ ${faNum(i + 1)}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={i === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(p.id, -1);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/70 text-white hover:bg-brand disabled:opacity-30 transition"
                        title="انتقال به بالا"
                        aria-label={`انتقال صفحهٔ ${faNum(i + 1)} به بالا`}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={i === pages.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(p.id, 1);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/70 text-white hover:bg-brand disabled:opacity-30 transition"
                        title="انتقال به پایین"
                        aria-label={`انتقال صفحهٔ ${faNum(i + 1)} به پایین`}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 px-5 py-3 bg-ink-2/70 shrink-0">
          {confirmClear ? <>
            <p className="me-auto text-xs text-muted" role="alert">همهٔ صفحات از محیط کار حذف شوند؟</p>
            <button type="button" ref={cancelClear} className="btn btn-ghost !px-4 !py-2 text-xs" onClick={() => setConfirmClear(false)}>انصراف</button>
            <button type="button" className="btn !px-4 !py-2 text-xs text-rose-300" onClick={() => { onClearAll(); onClose(); }}>
              <Trash2 className="size-3.5" /> حذف همهٔ صفحات
            </button>
          </> : <>
          <button
            type="button"
            ref={clearTrigger}
            onClick={() => setConfirmClear(true)}
            className="btn btn-ghost !px-5 !py-1.5 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" /> پاک‌سازی همه
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-primary !rounded-xl !px-6 !py-2 text-xs whitespace-nowrap"
          >
            تأیید
          </button>
          </>}
        </div>
      </div>
    </div>
  );
}
