import assert from 'node:assert/strict';
import test from 'node:test';
import { excerpt, formatTime, toPost } from '../src/lib/articles.ts';

const item = (overrides = {}) => ({
  slug: 'a-post',
  title: 'A post',
  bodyHtml: '<p>Hello</p><p>World</p>',
  metaDescription: null,
  coverImage: null,
  category: null,
  tags: [],
  publishedAt: '2026-10-06T01:30:00.000Z',
  updatedAt: '2026-10-06 01:30:00',
  ...overrides,
});

test('blank meta description falls back to the body excerpt', () => {
  assert.equal(toPost(item()).description, 'Hello World');
  assert.equal(toPost(item({ metaDescription: '  ' })).description, 'Hello World');
});

test('a set meta description wins over the excerpt', () => {
  assert.equal(toPost(item({ metaDescription: 'Real one' })).description, 'Real one');
});

test('updated is only reported when the post was revised after publishing', () => {
  assert.equal(toPost(item()).updated, undefined);
  assert.equal(toPost(item({ updatedAt: '2026-10-06 00:00:00' })).updated, undefined);
  assert.equal(
    toPost(item({ updatedAt: '2026-10-07 09:00:00' })).updated.toISOString(),
    '2026-10-07T09:00:00.000Z',
  );
  assert.equal(
    toPost(item({ updatedAt: '2026-10-07T09:00:00.000Z' })).updated.toISOString(),
    '2026-10-07T09:00:00.000Z',
  );
});

test('optional fields become optional rather than empty', () => {
  const bare = toPost(item());
  assert.equal('coverImage' in bare, false);
  assert.equal('category' in bare, false);
  assert.deepEqual(bare.tags, []);

  const full = toPost(item({ coverImage: 'https://media.test/a.png', category: { name: 'notes' }, tags: [{ name: 'x' }] }));
  assert.equal(full.coverImage, 'https://media.test/a.png');
  assert.equal(full.category, 'notes');
  assert.deepEqual(full.tags, ['x']);
});

test('excerpt strips markup, entities and whitespace, then truncates on a word boundary', () => {
  assert.equal(excerpt('<p>a &amp; b</p>\n<p>  c  </p>'), 'a b c');
  const long = excerpt(`<p>${'word '.repeat(60)}</p>`);
  assert.equal(long.length <= 161, true);
  assert.match(long, /\w…$/);
});

test('times read in Roman numerals, Nepal time', () => {
  assert.equal(formatTime(new Date('2026-10-06T03:45:00Z')), 'IX : XXX');
  assert.equal(formatTime(new Date('2026-10-06T06:15:00Z')), 'XII');
  assert.equal(formatTime(new Date('2026-10-06T11:29:00Z')), 'V : XIV');
  assert.equal(formatTime(new Date('2026-10-06T12:04:00Z')), 'V : XLIX');
});
