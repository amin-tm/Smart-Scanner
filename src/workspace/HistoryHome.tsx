import { useEffect, useState } from 'react';
import { ArrowUpLeft, Clock3, FileStack, Plus, Search, Trash2, Upload } from 'lucide-react';
import { deleteDocument, listDocuments, type RecentDocument } from '../lib/history';
import { faNum } from '../lib/storage';

function Cover({ blob }: { blob?: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url ? <img src={url} alt="" /> : <FileStack size={32} strokeWidth={1} />;
}

export default function HistoryHome({ pick, open, dragging }: {
  pick: () => void; open: (document: RecentDocument) => void; dragging: boolean;
}) {
  const [documents, setDocuments] = useState<RecentDocument[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    listDocuments().then(rows => { if (active) setDocuments(rows.sort((a, b) => b.updated - a.updated)); })
      .catch(() => { if (active) setError('خواندن تاریخچه انجام نشد.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const remove = async (id: string) => {
    try {
      await deleteDocument(id);
      setDocuments(rows => rows.filter(row => row.id !== id));
    } catch { setError('حذف سند از تاریخچه انجام نشد.'); }
  };
  const filtered = documents.filter(document => document.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return (
    <main className="history-home" data-dragging={dragging}>
      <section className="history-welcome">
        <div><span className="history-eyebrow">فضای کار شما</span><h1>از اینجا ادامه بده.</h1>
          <p>سندهای اخیرت اینجا هستند. برای شروع تازه، فایل‌ها را رها کن.</p></div>
        <button className="work-button work-primary" onClick={pick}><Plus size={19} /> سند جدید</button>
      </section>
      <button className="history-drop" onClick={pick}>
        <span className="history-drop-icon"><Upload size={24} strokeWidth={1.5} /></span>
        <span><strong>فایل‌ها را اینجا رها کن</strong><small>عکس، HEIC یا PDF</small></span>
        <ArrowUpLeft size={20} />
      </button>
      <section className="history-recent" aria-label="سندهای اخیر">
        <div className="history-heading"><h2><Clock3 size={19} /> سندهای اخیر <span>{faNum(documents.length)}</span></h2>
          <label className="history-search"><Search size={17} /><input aria-label="جست‌وجوی سندها" placeholder="جست‌وجو در سندها" value={query} onChange={event => setQuery(event.target.value)} /></label>
        </div>
        {error && <p role="alert">{error}</p>}
        {loading ? <p role="status">در حال خواندن تاریخچه…</p> : filtered.length ? (
          <div className="history-grid">{filtered.map(document => (
            <article className="history-card" key={document.id}>
              <button className="history-open" onClick={() => open(document)} aria-label={'باز کردن ' + document.name}>
                <span className="history-cover"><Cover blob={document.cover} /><span className="history-page-count"><FileStack size={13} />{faNum(document.pages.length)} صفحه</span></span>
                <strong title={document.name}>{document.name}</strong>
                <time dateTime={new Date(document.updated).toISOString()}>{new Intl.DateTimeFormat('fa-IR', {month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(document.updated)}</time>
              </button>
              <button className="history-delete" aria-label={'حذف از تاریخچه ' + document.name} title="حذف از تاریخچه" onClick={() => void remove(document.id)}><Trash2 size={15} /></button>
            </article>
          ))}</div>
        ) : <div className="history-empty"><FileStack size={30} strokeWidth={1} /><h3>{query ? 'سندی پیدا نشد' : 'اولین سندت را بساز'}</h3><p>{query ? 'نام دیگری را جست‌وجو کن.' : 'سندها و ویرایش‌ها به‌صورت خودکار روی این سیستم ذخیره می‌شوند.'}</p></div>}
      </section>
    </main>
  );
}
