import { Check, Home, CircleAlert, CircleArrowDown, ChevronLeft, ImageOff, Files, Plus, FilePlus2, ScanLine, Settings2, SlidersHorizontal, Upload } from 'lucide-react';
import scanLiteIcon from '../assets/scanlite.svg';
import { useEffect, useRef, type ReactNode } from 'react';
import { Slider, Spinner } from '../components/ui';
import { faNum } from '../lib/storage';
import { FILTERS, type Adjust, type FilterId, type Page } from '../lib/types';
import ExportMenu from './ExportMenu';

export function WorkspaceHeader({ home, homeDisabled, hasPages, busy, canExport, canExportImage, reset, save, saveImage, settings, updates, documentName, pageCount }: {
  home: () => void; homeDisabled: boolean;
  hasPages: boolean; busy: boolean; canExport: boolean; canExportImage: boolean; saveImage: () => void; reset: () => void; save: () => void; settings: () => void; updates: () => void;
  documentName?: string; pageCount: number;
}) {
  return (
    <header className="work-header">
      <div className="work-brand"><img src={scanLiteIcon} width={28} height={28} alt="" /><strong dir="ltr">ScanLite</strong></div>
      {hasPages && <nav className="work-document-context" aria-label="مسیر سند">
        <button type="button" className="work-home-crumb" onClick={home} disabled={homeDisabled} aria-label="خانه" title="ذخیره و بازگشت به سندهای اخیر"><Home size={16} /><span>سندهای اخیر</span></button>
        <ChevronLeft size={14} className="work-crumb-divider" aria-hidden="true" />
        <span className="work-document-title"><strong dir="auto" title={documentName}>{documentName?.replace(/\.[^.]+$/, '')}</strong><small>{faNum(pageCount)} صفحه{busy && <> <i aria-hidden="true" /> <Spinner className="size-3" /> در حال پردازش</>}</small></span>
      </nav>}
      <div className="work-actions">
        <div className="work-navigation-actions">
        <button className="work-button work-icon" aria-label="تنظیمات" title="تنظیمات" onClick={settings}><Settings2 size={18} /></button>
        {!hasPages && <button className="work-button work-icon" aria-label="به‌روزرسانی" title="به‌روزرسانی" onClick={updates}><CircleArrowDown size={18} /></button>}
        {hasPages && <button className="work-button" onClick={reset} disabled={homeDisabled} aria-label="کار جدید" title="شروع سند جدید"><FilePlus2 size={17} /><span className="work-action-label">سند جدید</span></button>}
        </div>
        {hasPages && <ExportMenu canPdf={canExport} canJpg={canExportImage} pages={pageCount} pdf={save} jpg={saveImage} />}
      </div>
    </header>
  );
}

export function DocumentList({ pages, selected, select, manage, pick }: {
  pages: Page[]; selected: string | null; select: (id: string) => void; manage: () => void; pick: () => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return (
    <aside className="work-pages" aria-label="صفحه‌های سند">
      <div className="work-pane-title">
        <h2>صفحه‌ها <span>{faNum(pages.length)}</span></h2>
        <button className="work-button work-icon" title="مدیریت صفحات" aria-label="مدیریت صفحات" onClick={manage}><Files size={17} /></button>
      </div>
      <ol className="work-page-list" ref={list}>
        {pages.map((page, index) => {
          const thumb = !page.autoCropPending && page.prev?.rev === page.rev ? page.prev?.url : page.thumbs?.[page.filter];
          return (
            <li key={page.id}>
              <button className="work-page" title={page.name} aria-label={`صفحهٔ ${faNum(index + 1)}`} aria-current={page.id === selected ? 'page' : undefined} onClick={() => select(page.id)}>
                <span className="work-thumbnail">
                  {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" draggable={false} /> : page.status === 'error' ?
                    <CircleAlert size={19} /> : page.status === 'ready' && !page.autoCropPending ? <Files size={16} /> : <Spinner className="size-4" />}
                </span>
                <span className="work-page-label"><span>صفحهٔ {faNum(index + 1)}</span>{page.id === selected && <span className="page-selected-mark" aria-hidden="true" />} {page.status === 'error' && <small>خطا در خواندن</small>}</span>
              </button>
            </li>
          );
        })}
        <li><button type="button" className="work-button work-add-page" aria-label="افزودن فایل" onClick={pick}><Plus size={17} /><span>افزودن فایل</span></button></li>
      </ol>
    </aside>
  );
}

export function WorkspaceCanvas({ title, status, children }: { title: string; status: string; children: ReactNode }) {
  return (
    <section className="work-editor" aria-label={title}>
      <span className="sr-only" role="status">{status}</span>
      <div className="work-stage">{children}</div>
    </section>
  );
}

export function FilterInspector({ page, pageNumber, apply, adjust, reset, applyAll, retryThumbnails }: {
  page: Page;
  pageNumber: number;
  apply: (filter: FilterId) => void;
  adjust: (change: Partial<Adjust>) => void;
  reset: () => void;
  applyAll?: () => void;
  retryThumbnails: () => void;
}) {
  const a = page.adjust;
  const enhanced = page.filter !== 'original' && page.filter !== 'invert';
  return (
    <aside className="work-inspector" aria-label="تنظیمات تصویر" tabIndex={-1}>
      <div className="work-pane-title"><h2><SlidersHorizontal size={16} /> تنظیمات تصویر</h2></div>
      <div className="work-inspector-scroll">
        <div className="inspector-page-context"><span>صفحهٔ {faNum(pageNumber)}</span><strong dir="auto" title={page.name}>{page.name}</strong></div>
        <details className="inspector-section" open>
        <summary>ظاهر سند</summary>
        <div className="work-presets" role="group" aria-label="فیلترهای تصویر">
          {FILTERS.map(option => {
            const thumb = page.thumbs?.[option.id];
            return (
              <button key={option.id} type="button" className="work-preset" aria-pressed={page.filter === option.id}
                aria-label={option.label} title={option.hint} onClick={() => apply(option.id)}>
                <span className="work-filter-sample" data-filter={option.id} aria-hidden="true">
                  {thumb ? <img src={thumb} alt="" /> : page.thumbnailError ? <ImageOff size={16} /> : <Spinner className="size-4" />}
                  {page.filter === option.id && <span className="inspector-filter-check"><Check size={10} strokeWidth={3} /></span>}
                </span>
                <span>{option.label}</span>
                {option.id === 'invert' && <small className="filter-mode-hint">دارک‌مود</small>}
              </button>
            );
          })}
        </div>
        {page.thumbnailError && <button type="button" className="work-button work-thumb-retry" onClick={retryThumbnails}>تلاش دوباره برای نمونهٔ فیلترها</button>}
        </details>
        <section className="work-adjustments" aria-label="تنظیمات دقیق">
          <div className="work-adjustment-heading"><h3>تنظیم دقیق</h3><button type="button" className="work-button" onClick={reset} title="بازنشانی مقادیر این صفحه">بازنشانی</button></div>
          {enhanced && <details className="inspector-section" open><summary>پردازش سند</summary><div className="inspector-controls">
            <Slider compact label="شدت فیلتر" value={a.strength} onChange={value => adjust({ strength: value })} />
            {page.filter !== 'lighten' && <Slider compact label="پررنگی متن" value={a.threshold} onChange={value => adjust({ threshold: value })} />}
          </div></details>}
          <details className="inspector-section" open><summary>نور و جزئیات</summary><div className="inspector-controls">
            <Slider compact label="روشنایی" value={a.brightness} min={-100} max={100} onChange={value => adjust({ brightness: value })} />
            <Slider compact label="کنتراست" value={a.contrast} min={-100} max={100} onChange={value => adjust({ contrast: value })} />
            {page.filter !== 'bw' && <Slider compact label="وضوح و تیزی" value={a.sharpness} onChange={value => adjust({ sharpness: value })} />}
          </div></details>
        </section>
        {applyAll && <div className="inspector-footer"><button type="button" className="work-button" onClick={applyAll}>اعمال به همهٔ صفحات</button><small>فیلتر و تنظیماتِ همین صفحه</small></div>}
      </div>
    </aside>
  );
}

export function ImportLanding({ pick, dragging, busy }: { pick: () => void; dragging: boolean; busy: boolean }) {
  return (
    <main className="work-landing">
      <div className="work-import" data-dragging={dragging}>
        <div className="work-import-copy">
          <div className="work-import-icon" aria-hidden="true"><ScanLine size={35} strokeWidth={1.5} /></div>
          <h1>اسکن و آماده‌سازی سند</h1>
          <p>{busy ? 'در حال خواندن فایل‌ها…' : 'عکس، HEIC یا پی‌دی‌اف را اینجا رها کنید.'}</p>
          <button className="work-button work-primary" onClick={pick}><Upload size={18} /> انتخاب فایل</button>
        </div>
      </div>
    </main>
  );
}
