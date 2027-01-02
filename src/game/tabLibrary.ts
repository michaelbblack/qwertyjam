// Keeps imported tabs between visits. The original files are stored, not the charts made from them, so a saved song
// is always charted by the current version of the game. It all stays in this browser, in IndexedDB.

export interface SavedTab {
  tabId: string;
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  trackIndex: number; // the part last chosen
  addedAt: number; // newest first on the set list
}

const DB_NAME = 'keytar-tabs';
const STORE = 'tabs';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'tabId' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      // The browser can close it at any time, or another tab can want a newer version: open it afresh next time
      db.onclose = () => (opening = null);
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

// Resolves once the work is safely on disk
async function inStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function loadTabs(): Promise<SavedTab[]> {
  const tabs = (await inStore<SavedTab[]>('readonly', (store) => store.getAll())) ?? [];
  return tabs.sort((a, b) => b.addedAt - a.addedAt);
}

export async function saveTabs(tabs: SavedTab[]): Promise<void> {
  await inStore('readwrite', (store) => {
    for (const tab of tabs) store.put(tab);
  });
  // Ask the browser not to clear it when disk space runs low. It may say no, and the tabs are saved either way.
  void navigator.storage?.persist?.().catch(() => {});
}

export async function saveTrack(tabId: string, trackIndex: number): Promise<void> {
  await inStore('readwrite', (store) => {
    const request = store.get(tabId) as IDBRequest<SavedTab | undefined>;
    request.onsuccess = () => {
      if (request.result) store.put({ ...request.result, trackIndex });
    };
  });
}

export async function deleteTab(tabId: string): Promise<void> {
  await inStore('readwrite', (store) => {
    store.delete(tabId);
  });
}
