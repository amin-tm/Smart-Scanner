import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowDownToLine, ChevronDown, FileDown, ImageDown } from 'lucide-react';
import { faNum } from '../lib/storage';
import { Presence } from '../components/ui';

/** One export entry point, with explicit formats and discoverable shortcuts. */
export default function ExportMenu({ canPdf, canJpg, pages, pdf, jpg }: {
  canPdf: boolean; canJpg: boolean; pages: number; pdf: () => void; jpg: () => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const bindMenu = useCallback((element: HTMLDivElement | null) => {
    menu.current = element;
    if (element && !element.inert) element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('pointerdown', outside); };
  }, [open]);
  useEffect(() => { if (!canPdf && !canJpg) setOpen(false); }, [canPdf, canJpg]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const keys = (event: KeyboardEvent) => {
    // A menu owns ordinary keys; editor shortcuts must not run underneath it.
    if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key === 'Tab') { close(); return; }
    const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
      (current + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    items[next].focus();
  };
  return (
    <div className="work-export-menu" ref={container} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
    }}>
      <button ref={trigger} type="button" className="work-button work-primary work-export-trigger" aria-label="خروجی گرفتن"
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} disabled={!canPdf && !canJpg}
        onClick={() => setOpen(current => !current)} onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); setOpen(true); }
        }}>
        <ArrowDownToLine size={17} /><span>خروجی</span><ChevronDown size={13} className="export-chevron" />
      </button>
      <Presence show={open} ms={160}><div ref={bindMenu} className="work-export-popover" id={id} role="menu" aria-label="فرمت خروجی" aria-hidden={!open || undefined} inert={!open} onKeyDown={keys}>
        <div className="export-menu-heading"><strong>خروجی سند</strong><span>{faNum(pages)} صفحه</span></div>
        <button type="button" role="menuitem" aria-label="ساخت PDF" disabled={!canPdf} onClick={() => { close(); pdf(); }}>
          <span className="export-format-icon"><FileDown size={19} /></span><span className="export-format-copy"><strong>سند <bdi>PDF</bdi></strong><small>همهٔ صفحه‌ها در یک فایل</small></span><kbd>Ctrl S</kbd>
        </button>
        <button type="button" role="menuitem" aria-label="خروجی عکس" disabled={!canJpg} onClick={() => { close(); jpg(); }}>
          <span className="export-format-icon"><ImageDown size={19} /></span><span className="export-format-copy"><strong>تصویر <bdi>JPG</bdi></strong><small>هر صفحه، یک عکس جداگانه</small></span><kbd>Ctrl ⇧ S</kbd>
        </button>
      </div></Presence>
    </div>
  );
}
