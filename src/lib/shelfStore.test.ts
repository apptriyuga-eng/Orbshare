import assert from 'node:assert/strict';
import test from 'node:test';
import type { ShelfItem } from '../types/app';
import {
  countShelfCategories,
  filterShelfItems,
  getShelfCategory,
  getShelfItemBadge,
} from './shelfHelpers';
import { hydrateShelfItem, serializeShelfItem } from './shelfStore';

const makeItems = (): ShelfItem[] => [
  {
    id: 'img_1',
    itemKind: 'file',
    name: 'Sunset.png',
    size: 1024,
    mimeType: 'image/png',
    createdAt: 300,
  },
  {
    id: 'doc_1',
    itemKind: 'file',
    name: 'Report.pdf',
    size: 2048,
    mimeType: 'application/pdf',
    createdAt: 200,
  },
  {
    id: 'note_1',
    itemKind: 'note',
    name: 'Meetup link',
    size: 24,
    mimeType: 'text/plain',
    noteText: 'https://example.com/meet',
    createdAt: 100,
  },
];

test('getShelfCategory and countShelfCategories group photos, files, and notes', () => {
  const items = makeItems();
  assert.equal(getShelfCategory(items[0]), 'photo');
  assert.equal(getShelfCategory(items[1]), 'file');
  assert.equal(getShelfCategory(items[2]), 'note');
  assert.deepEqual(countShelfCategories(items), {
    all: 3,
    photo: 1,
    file: 1,
    note: 1,
  });
});

test('filterShelfItems filters by category and case-insensitive search query', () => {
  const items = makeItems();
  assert.equal(filterShelfItems(items, 'all', '').length, 3);
  assert.deepEqual(
    filterShelfItems(items, 'photo', '').map((i) => i.id),
    ['img_1']
  );
  assert.deepEqual(
    filterShelfItems(items, 'all', 'example.com').map((i) => i.id),
    ['note_1']
  );
  assert.deepEqual(
    filterShelfItems(items, 'file', 'REPORT').map((i) => i.id),
    ['doc_1']
  );
});

test('getShelfItemBadge formats extensions, links, and notes', () => {
  const items = makeItems();
  assert.equal(getShelfItemBadge(items[0]), 'PNG');
  assert.equal(getShelfItemBadge(items[1]), 'PDF');
  assert.equal(getShelfItemBadge(items[2]), 'LINK');
});

test('serializeShelfItem and hydrateShelfItem preserve metadata and note text', () => {
  const note = makeItems()[2];
  const record = serializeShelfItem(note);
  const hydrated = hydrateShelfItem(record);
  assert.equal(hydrated.id, note.id);
  assert.equal(hydrated.noteText, note.noteText);
  assert.equal(hydrated.name, note.name);
});
