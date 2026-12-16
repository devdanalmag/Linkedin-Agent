import type { DraftItem } from '../types';

const DB_NAME = 'linkedin-agent-db';
const DB_VERSION = 1;
const STORE_DRAFTS = 'drafts';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        const store = db.createObjectStore(STORE_DRAFTS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    openDb()
      .then((db) => {
        const tx = db.transaction(STORE_DRAFTS, mode);
        const store = tx.objectStore(STORE_DRAFTS);
        const req = operation(store);

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction failed'));
        };
      })
      .catch(reject);
  });
}

export async function listDrafts(): Promise<DraftItem[]> {
  const items = await runTransaction<DraftItem[]>('readonly', (store) => store.getAll());
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getDraft(id: string): Promise<DraftItem | undefined> {
  return runTransaction<DraftItem | undefined>('readonly', (store) => store.get(id));
}

export async function saveDraft(draft: DraftItem): Promise<void> {
  await runTransaction('readwrite', (store) => store.put(draft));
}

export async function deleteDraft(id: string): Promise<void> {
  await runTransaction('readwrite', (store) => store.delete(id));
}

export async function getNextQueuedDraft(): Promise<DraftItem | null> {
  const items = await listDrafts();
  const queued = items
    .filter((item) => item.status === 'queued')
    .sort((a, b) => a.createdAt - b.createdAt);
  return queued[0] ?? null;
}

export function createEmptyDraft(overrides?: Partial<DraftItem>): DraftItem {
  return {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    status: 'drafted',
    imageBlob: null,
    imageMimeType: null,
    imageName: null,
    userContextNote: '',
    generatedHooks: [],
    selectedHookIndex: 0,
    generatedBody: '',
    generatedHashtags: [],
    finalEditedText: '',
    ...overrides,
  };
}
