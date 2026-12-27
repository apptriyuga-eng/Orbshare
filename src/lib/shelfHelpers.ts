import { isSafeHttpUrl } from '../shared/protocol';
import type { ShelfItem } from '../types/app';

export type ShelfCategory = 'photo' | 'file' | 'note';
export type ShelfFilter = 'all' | ShelfCategory;

export function getShelfCategory(item: ShelfItem): ShelfCategory {
  if (item.itemKind === 'note') return 'note';
  if (item.mimeType.startsWith('image/')) return 'photo';
  return 'file';
}

export function countShelfCategories(items: ShelfItem[]): {
  all: number;
  photo: number;
  file: number;
  note: number;
} {
  let photo = 0;
  let file = 0;
  let note = 0;
  for (const item of items) {
    const cat = getShelfCategory(item);
    if (cat === 'photo') photo += 1;
    else if (cat === 'note') note += 1;
    else file += 1;
  }
  return { all: items.length, photo, file, note };
}

export function filterShelfItems(
  items: ShelfItem[],
  filter: ShelfFilter,
  query: string
): ShelfItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter !== 'all' && getShelfCategory(item) !== filter) return false;
    if (!q) return true;
    if (item.name.toLowerCase().includes(q)) return true;
    if (item.noteText && item.noteText.toLowerCase().includes(q)) return true;
    return false;
  });
}

export function getShelfItemBadge(item: ShelfItem): string {
  if (item.itemKind === 'note') {
    return item.noteText && isSafeHttpUrl(item.noteText) ? 'LINK' : 'NOTE';
  }
  const dot = item.name.lastIndexOf('.');
  if (dot > 0 && dot < item.name.length - 1) {
    const ext = item.name.slice(dot + 1).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (ext) return ext.slice(0, 4);
  }
  if (item.mimeType.startsWith('image/')) return 'IMG';
  if (item.mimeType.startsWith('video/')) return 'VID';
  if (item.mimeType.startsWith('audio/')) return 'AUD';
  return 'FILE';
}
