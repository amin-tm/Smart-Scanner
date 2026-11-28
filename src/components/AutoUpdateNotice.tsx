import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleArrowDown, RefreshCw } from 'lucide-react';
import { checkUpdate, getVersion, installUpdate, isDesktop } from '../lib/desktop';
import { version as previewVersion } from '../../package.json';
import { Modal, Presence, Spinner } from './ui';

export default function AutoUpdateNotice({ open, onClose, hasWork, onAvailable }: {
  open: boolean;
  onClose: () => void;
  hasWork: boolean;
  onAvailable: (version: string | null) => void;
}) {
  const desktop = isDesktop();
  const [currentVersion, setCurrentVersion] = useState(previewVersion);
  useEffect(() => { void getVersion().then(version => { if (version) setCurrentVersion(version); }); }, []);
  const [version, setVersion] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'checking' | 'checked' | 'installing'>('idle');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const running = useRef(false);
  const lastChecked = useRef(0);

  const check = useCallback(async (force = false) => {
    if (!desktop || running.current) return;
    if (!force && Date.now() - lastChecked.current < 60_000) return;
    running.current = true;
    setStatus('checking');
    setError('');
    try {
      const next = await checkUpdate();
      setVersion(next);
      lastChecked.current = Date.now();
      onAvailable(next);
      setStatus('checked');
    } catch (error) {
      console.warn('[updater] check failed', error);
      setError('بررسی نسخهٔ جدید انجام نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.');
      setStatus('idle');
    } finally {
      running.current = false;
    }
  }, [desktop, onAvailable]);

  useEffect(() => {
    if (!desktop) return;
    const refresh = () => { void check(); };
    const first = window.setTimeout(refresh, 1500);
    const periodic = window.setInterval(refresh, 4 * 60 * 60 * 1000);
    window.addEventListener('online', refresh);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(periodic);
      window.removeEventListener('online', refresh);
    };
  }, [desktop, check]);

  useEffect(() => { if (open) void check(); }, [open, check]);
  useEffect(() => { if (!open) setConfirm(false); }, [open]);

  const install = async () => {
    if (!desktop || running.current) return;
    if (hasWork && !confirm) { setConfirm(true); return; }
    running.current = true;
    setStatus('installing');
    setError('');
    setConfirm(false);
    try {
      if (!(await installUpdate())) {
        setVersion(null);
        onAvailable(null);
      }
    } catch (error) {
      console.warn('[updater] installation failed', error);
      setError('دانلود یا نصب نسخهٔ جدید انجام نشد. دوباره تلاش کنید.');
    } finally {
      running.current = false;
      setStatus('checked');
    }
  };

  const busy = status === 'checking' || status === 'installing';
  const message = !desktop ? 'بررسی و نصب به‌روزرسانی در برنامهٔ ویندوز انجام می‌شود.'
    : status === 'checking' ? 'در حال بررسی نسخهٔ جدید…'
    : status === 'installing' ? 'در حال دانلود و نصب…'
    : version ? 'نسخهٔ جدید آمادهٔ نصب است.'
    : status === 'checked' ? 'ScanLite به‌روز است.' : '';

  return (
    <Presence show={open}>
      <Modal title="به‌روزرسانی ScanLite" width="snap-dialog-update" onClose={onClose}>
        <div className="work-update-card">
          <span className="work-update-icon" aria-hidden="true"><CircleArrowDown size={25} /></span>
          <div>
            <strong>نسخهٔ نصب‌شده <bdi>{currentVersion}</bdi></strong>
            {version && <div>نسخهٔ جدید <bdi>{version}</bdi></div>}
            <p role="status">{message}</p>
          </div>
        </div>
        {error && <p className="work-update-message" role="alert">{error}</p>}
        {confirm && <p className="work-update-message">نصب، برنامه را می‌بندد. اگر سند فعلی را ذخیره کرده‌اید، نصب را تأیید کنید.</p>}
        {desktop && <div className="work-update-actions">
          {confirm && <button className="work-button" onClick={() => setConfirm(false)}>انصراف</button>}
          {!confirm && <button className="work-button" disabled={busy} onClick={() => void check(true)}>
            {status === 'checking' ? <Spinner className="size-4" /> : <RefreshCw size={16} />} بررسی نسخهٔ جدید
          </button>}
          {version && <button className="work-button work-primary" disabled={busy} onClick={() => void install()}>
            {confirm ? 'تأیید نصب' : 'دانلود و نصب'}
          </button>}
        </div>}
      </Modal>
    </Presence>
  );
}
