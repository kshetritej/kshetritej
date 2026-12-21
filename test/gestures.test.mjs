import assert from 'node:assert/strict';
import test from 'node:test';
import { createHolder } from '../src/lib/gestures.ts';

/** A hand at (x, y): palm 0.2 tall; open, pinching (thumb on index tip) or a fist. */
const hand = (x, y, pose = 'open') => {
  const points = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  points[9] = { x, y: y - 0.2, z: 0 };
  for (const tip of [8, 12, 16, 20]) points[tip] = { x, y: y - (pose === 'fist' ? 0.2 : 0.4), z: 0 };
  points[4] = pose === 'pinch' ? { ...points[8] } : { x: x - 0.2, y: y - 0.1, z: 0 };
  return points;
};
const onBook = (at) => at.x < 0.5;
const times = (n, holder, hands) => Array.from({ length: n }, () => holder.read(hands)).at(-1);

test('closing the hand on the book picks it up, by pinch or fist', () => {
  for (const pose of ['pinch', 'fist']) {
    const holder = createHolder(onBook);
    assert.equal(holder.read([hand(0.3, 0.8)]).holder, undefined);
    assert.ok(holder.read([hand(0.3, 0.8, pose)]).holder);
  }
});

test('gripping away from the book, or arriving already closed, picks nothing up', () => {
  const away = createHolder(onBook);
  away.read([hand(0.9, 0.8)]);
  assert.equal(away.read([hand(0.9, 0.8, 'fist')]).holder, undefined);
  assert.equal(away.read([hand(0.3, 0.8, 'fist')]).holder, undefined);
});

test('the book is carried anywhere, and put back only after the hand stays open', () => {
  const holder = createHolder(onBook);
  holder.read([hand(0.3, 0.8)]);
  holder.read([hand(0.3, 0.8, 'fist')]);
  for (let x = 0.3; x < 0.9; x += 0.05) assert.ok(holder.read([hand(x, 0.8, 'fist')]).holder);
  assert.ok(times(9, holder, [hand(0.9, 0.8)]).holder);
  assert.equal(holder.read([hand(0.9, 0.8)]).holder, undefined);
});

test('a briefly lost hand keeps the book, a long gone one returns it', () => {
  const holder = createHolder(onBook);
  holder.read([hand(0.3, 0.8)]);
  holder.read([hand(0.3, 0.8, 'fist')]);
  times(29, holder, []);
  assert.ok(holder.read([hand(0.3, 0.8, 'fist')]).holder);
  times(30, holder, []);
  assert.equal(holder.read([hand(0.3, 0.8, 'fist')]).holder, undefined);
});

test('a second hand is reported while the book is held', () => {
  const holder = createHolder(onBook);
  holder.read([hand(0.3, 0.8)]);
  holder.read([hand(0.3, 0.8, 'pinch')]);
  assert.ok(holder.read([hand(0.3, 0.8, 'pinch'), hand(0.8, 0.8)]).other);
});

test('one raised finger spins the book, two inspect it', () => {
  const up = (n) => {
    const points = hand(0.3, 0.8, 'fist');
    for (const tip of [8, 12].slice(0, n)) points[tip] = { x: 0.3, y: 0.4, z: 0 };
    return points;
  };
  const holder = createHolder(onBook);
  holder.read([hand(0.3, 0.8)]);
  holder.read([hand(0.3, 0.8, 'fist')]);
  assert.equal(holder.read([up(1)]).pose, 'spin');
  assert.equal(holder.read([up(2)]).pose, 'inspect');
});

test('a flick throws the book, and a closed hand catches it in the air', () => {
  const holder = createHolder(onBook);
  holder.read([hand(0.3, 0.8)]);
  holder.read([hand(0.3, 0.8, 'fist')]);
  const frames = [0.8, 0.65, 0.5, 0.35].map((y) => holder.read([hand(0.3, y, 'fist')]));
  const { thrown, holder: still } = frames.find((f) => f.thrown);
  assert.ok(thrown.y < 0);
  assert.equal(still, undefined);
  assert.equal(holder.read([hand(0.3, 0.3, 'fist')], true).holder, undefined);
  assert.ok(times(8, holder, [hand(0.3, 0.3, 'fist')]).holder === undefined);
  assert.ok(holder.read([hand(0.3, 0.3, 'fist')], true).holder);
});
