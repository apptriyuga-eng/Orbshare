export const SHARE_TARGET_DB = 'triyuga_share_target_v1';
export const SHARE_TARGET_STORE = 'pending';
export const SHARE_TARGET_KEY = 'latest';

export interface RawShareTargetPayload {
  files?: File[];
  title?: string;
  text?: string;
  url?: string;
  createdAt?: number;
}

export interface ConsumedShareTarget {
  files: File[];
  noteText: string | null;
}

export function isShareTargetUrl(search: string): boolean {
  try {
    const params = new URLSearchParams(search);
    return params.get('share-target') === '1';
  } catch {
    return false;
  }
}

export function stripShareTargetParam(href: string): string {
  try {
    const parsed = new URL(href);
    parsed.searchParams.delete('share-target');
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

export function extractSharedNoteText(payload: {
  title?: string;
  text?: string;
  url?: string;
}): string | null {
  const parts: string[] = [];
  const title = payload.title?.trim() ?? '';
  const text = payload.text?.trim() ?? '';
  const url = payload.url?.trim() ?? '';

  if (title && title !== text && title !== url) parts.push(title);
  if (text) parts.push(text);
  if (url && !text.includes(url)) parts.push(url);

  const combined = parts.join('\n').trim();
  return combined.length > 0 ? combined : null;
}

export async function consumePendingShareTarget(): Promise<ConsumedShareTarget | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SHARE_TARGET_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SHARE_TARGET_STORE)) {
          db.createObjectStore(SHARE_TARGET_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction(SHARE_TARGET_STORE, 'readwrite');
          const store = tx.objectStore(SHARE_TARGET_STORE);
          const getReq = store.get(SHARE_TARGET_KEY);
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
          getReq.onsuccess = () => {
            const raw = getReq.result as RawShareTargetPayload | undefined;
            store.delete(SHARE_TARGET_KEY);
            tx.oncomplete = () => {
              db.close();
              if (!raw) {
                resolve(null);
                return;
              }
              const files = Array.isArray(raw.files)
                ? raw.files.filter((f) => f && typeof f.size === 'number' && typeof f.name === 'string')
                : [];
              const noteText =
                files.length === 0 ? extractSharedNoteText(raw) : null;
              if (files.length === 0 && !noteText) {
                resolve(null);
                return;
              }
              resolve({ files, noteText });
            };
            tx.onerror = () => {
              db.close();
              resolve(null);
            };
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}
