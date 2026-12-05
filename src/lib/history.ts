import type { Page } from './types';

export type SavedPage = Pick<Page, 'id' | 'name' | 'blob' | 'width' | 'height' | 'quad' | 'autoQuad' | 'detected' | 'autoCropPending' | 'rotation' | 'filter' | 'adjust' | 'fromPdf' | 'rev'>;
export interface RecentDocument {
  id: string;
  name: string;
  updated: number;
  pages: SavedPage[];
  cover?: Blob;
}

let database: Promise<IDBDatabase> | undefined;
function open() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('scanlite-documents', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('documents', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(request.error); };
  });
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('documents', mode);
    const request = action(tx.objectStore('documents'));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('History transaction aborted'));
  });
}
export const saveDocument = (document: RecentDocument) => transaction('readwrite', store => store.put(document));
export const listDocuments = () => transaction('readonly', store => store.getAll()) as Promise<RecentDocument[]>;
export const deleteDocument = (id: string) => transaction('readwrite', store => store.delete(id));
