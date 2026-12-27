import type { ShelfItem } from '../types/app';

const SHELF_DB_NAME = 'triyuga_shelf_v1';
const SHELF_DB_VERSION = 1;
const SHELF_STORE_NAME = 'items';

export interface StoredShelfRecord {
  id: string;
  itemKind: 'file' | 'note';
  name: string;
  size: number;
  mimeType: string;
  blob?: Blob;
  noteText?: string;
  thumbBase64?: string;
  createdAt: number;
}

export function serializeShelfItem(item: ShelfItem): StoredShelfRecord {
  return {
    id: item.id,
    itemKind: item.itemKind,
    name: item.name,
    size: item.size,
    mimeType: item.mimeType,
    blob: item.file,
    noteText: item.noteText,
    thumbBase64: item.thumbBase64,
    createdAt: item.createdAt,
  };
}

export function hydrateShelfItem(record: StoredShelfRecord): ShelfItem {
  let file: File | undefined;
  let previewUrl: string | undefined;

  if (record.itemKind === 'file' && record.blob) {
    try {
      file =
        record.blob instanceof File
          ? record.blob
          : new File([record.blob], record.name, {
              type: record.mimeType || 'application/octet-stream',
              lastModified: record.createdAt,
            });
    } catch {
      file = record.blob as unknown as File;
    }
    if (
      file &&
      record.mimeType.startsWith('image/') &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        previewUrl = URL.createObjectURL(file);
      } catch {
        previewUrl = record.thumbBase64;
      }
    }
  }

  if (!previewUrl && record.thumbBase64) {
    previewUrl = record.thumbBase64;
  }

  return {
    id: record.id,
    itemKind: record.itemKind,
    name: record.name,
    size: record.size,
    mimeType: record.mimeType,
    file,
    noteText: record.noteText,
    previewUrl,
    thumbBase64: record.thumbBase64,
    createdAt: record.createdAt,
  };
}

function openShelfDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(SHELF_DB_NAME, SHELF_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHELF_STORE_NAME)) {
        db.createObjectStore(SHELF_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open shelf DB'));
  });
}

export async function loadStoredShelf(): Promise<ShelfItem[]> {
  try {
    const db = await openShelfDb();
    return await new Promise<ShelfItem[]>((resolve) => {
      const tx = db.transaction(SHELF_STORE_NAME, 'readonly');
      const req = tx.objectStore(SHELF_STORE_NAME).getAll();
      req.onsuccess = () => {
        const records = Array.isArray(req.result) ? (req.result as StoredShelfRecord[]) : [];
        records.sort((a, b) => b.createdAt - a.createdAt);
        const hydrated = records
          .filter((r) => r.itemKind === 'note' || Boolean(r.blob))
          .map(hydrateShelfItem);
        db.close();
        resolve(hydrated);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

export async function saveShelfItems(items: ShelfItem[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const db = await openShelfDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SHELF_STORE_NAME, 'readwrite');
      const store = tx.objectStore(SHELF_STORE_NAME);
      for (const item of items) {
        if (item.itemKind === 'file' && !item.file) continue;
        store.put(serializeShelfItem(item));
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

export async function deleteStoredShelfItem(id: string): Promise<void> {
  try {
    const db = await openShelfDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SHELF_STORE_NAME, 'readwrite');
      tx.objectStore(SHELF_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
}

export async function deleteStoredShelfItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openShelfDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SHELF_STORE_NAME, 'readwrite');
      const store = tx.objectStore(SHELF_STORE_NAME);
      for (const id of ids) store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
}

export async function clearStoredShelf(): Promise<void> {
  try {
    const db = await openShelfDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SHELF_STORE_NAME, 'readwrite');
      tx.objectStore(SHELF_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
}
