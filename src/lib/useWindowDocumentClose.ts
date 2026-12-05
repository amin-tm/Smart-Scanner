import { useEffect, useRef } from 'react';
import { finishWindowClose } from './desktop';

/** Native close is acknowledged only after the document is safely archived. */
export function useWindowDocumentClose(closeDocument: () => Promise<boolean>) {
  const latest = useRef(closeDocument);
  latest.current = closeDocument;
  const running = useRef(false);
  useEffect(() => {
    const close = async () => {
      if (running.current) return;
      running.current = true;
      try {
        if (await latest.current()) await finishWindowClose();
      } catch (error) { console.warn('Document close failed', error); }
      finally { running.current = false; }
    };
    window.addEventListener('scanlite:close-requested', close);
    return () => window.removeEventListener('scanlite:close-requested', close);
  }, []);
}
