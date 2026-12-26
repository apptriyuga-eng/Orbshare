export type HistoryDirection = 'send' | 'receive';
export type HistoryStatus = 'completed' | 'declined' | 'cancelled' | 'failed';

export interface StoredTransferRecord {
  id: string;
  direction: HistoryDirection;
  status: HistoryStatus;
  name: string;
  size: number;
  mimeType: string;
  itemKind: 'file' | 'note';
  noteText?: string;
  peerName: string;
  peerId: string;
  timestamp: number;
  speedBytesPerSec?: number;
  durationMs?: number;
  encrypted?: boolean;
  thumbBase64?: string;
  blob?: Blob;
  // Backward-compatibility alias for older v1 records
  senderName?: string;
  senderPeerId?: string;
  receivedAt?: number;
}

export type StoredReceivedFile = StoredTransferRecord;

const DB_NAME = 'orbitdrop_inbox_v1';
const DB_VERSION = 3;
const STORE_NAME = 'received_files';
const OUTBOX_STORE_NAME = 'outbox_queue';

export interface OutboxQueueItem {
  id: string;
  spaceId: string;
  targetPeerId: string;
  targetPeerName: string;
  itemKind: 'file' | 'note';
  name: string;
  size: number;
  mimeType: string;
  blob?: Blob;
  noteText?: string;
  thumbBase64?: string;
  createdAt: number;
}

function normalizeRecord(raw: StoredTransferRecord): StoredTransferRecord {
  return {
    ...raw,
    direction: raw.direction ?? 'receive',
    status: raw.status ?? 'completed',
    peerName: raw.peerName ?? raw.senderName ?? 'Unknown Device',
    peerId: raw.peerId ?? raw.senderPeerId ?? '',
    timestamp: raw.timestamp ?? raw.receivedAt ?? Date.now(),
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(OUTBOX_STORE_NAME)) {
        const outbox = db.createObjectStore(OUTBOX_STORE_NAME, { keyPath: 'id' });
        outbox.createIndex('spaceId', 'spaceId', { unique: false });
        outbox.createIndex('targetPeerId', 'targetPeerId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function enqueueOutboxItem(item: OutboxQueueItem): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE_NAME, 'readwrite');
      tx.objectStore(OUTBOX_STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to queue outbox item.'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not store outbox item in IndexedDB:', err);
  }
}

export async function listOutboxItems(spaceId?: string): Promise<OutboxQueueItem[]> {
  try {
    const db = await openDatabase();
    const items = await new Promise<OutboxQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE_NAME, 'readonly');
      const request = tx.objectStore(OUTBOX_STORE_NAME).getAll();
      request.onsuccess = () => {
        let rows = (request.result as OutboxQueueItem[]) ?? [];
        if (spaceId) {
          rows = rows.filter((r) => r.spaceId === spaceId);
        }
        rows.sort((a, b) => a.createdAt - b.createdAt);
        resolve(rows);
      };
      request.onerror = () => reject(request.error ?? new Error('Failed to list outbox items.'));
    });
    db.close();
    return items;
  } catch (err) {
    console.warn('Could not list outbox items from IndexedDB:', err);
    return [];
  }
}

export async function deleteOutboxItem(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE_NAME, 'readwrite');
      tx.objectStore(OUTBOX_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete outbox item.'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not delete outbox item from IndexedDB:', err);
  }
}

export async function clearOutboxForPeer(spaceId: string, targetPeerId: string): Promise<void> {
  const items = await listOutboxItems(spaceId);
  const matching = items.filter((item) => item.targetPeerId === targetPeerId);
  await Promise.all(matching.map((item) => deleteOutboxItem(item.id)));
}

export async function clearOutboxForSpace(spaceId: string): Promise<void> {
  const items = await listOutboxItems(spaceId);
  await Promise.all(items.map((item) => deleteOutboxItem(item.id)));
}

export async function saveTransferRecord(record: StoredTransferRecord): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(normalizeRecord(record));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store transfer record.'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not persist transfer record in IndexedDB:', err);
  }
}

export const saveReceivedFile = saveTransferRecord;

export async function listTransferHistory(): Promise<StoredTransferRecord[]> {
  try {
    const db = await openDatabase();
    const records = await new Promise<StoredTransferRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        const rows = ((request.result as StoredTransferRecord[]) ?? []).map(normalizeRecord);
        rows.sort((a, b) => b.timestamp - a.timestamp);
        resolve(rows);
      };
      request.onerror = () => reject(request.error ?? new Error('Failed to read transfer history.'));
    });
    db.close();
    return records;
  } catch (err) {
    console.warn('Could not list transfer history from IndexedDB:', err);
    return [];
  }
}

export const listReceivedFiles = listTransferHistory;

export async function deleteTransferRecord(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete transfer record.'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not delete transfer record from IndexedDB:', err);
  }
}

export const deleteReceivedFile = deleteTransferRecord;

export async function clearTransferHistory(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear transfer history.'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not clear transfer history from IndexedDB:', err);
  }
}

export const clearReceivedFiles = clearTransferHistory;
