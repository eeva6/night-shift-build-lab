const test = require('node:test'), assert = require('node:assert');
const Q = require('../queue.js');
const ep = id => ({ id, title: id });
const mk = () => ({ current: null, queue: [], history: {}, backStack: [] });
test('add dedupes and respects front/back', () => {
  const S = mk(); Q.add(S, ep('a')); Q.add(S, ep('b')); Q.add(S, ep('c'), true); Q.add(S, ep('a'));
  assert.deepEqual(S.queue.map(q => q.id), ['c', 'b', 'a']);
});
test('advance returns head, empties to null', () => {
  const S = mk(); Q.add(S, ep('a')); Q.add(S, ep('b'));
  assert.equal(Q.advance(S, 0, 100).id, 'a'); assert.equal(Q.advance(S, 0, 100).id, 'b'); assert.equal(Q.advance(S, 0, 100), null);
});
test('advance marks current done only near the end', () => {
  const S = mk(); S.current = ep('x'); S.history.x = { pos: 0, done: false };
  Q.advance(S, 50, 100); assert.equal(S.history.x.done, false);
  Q.advance(S, 80, 100); assert.equal(S.history.x.done, true);
});
test('pushBack ignores short listens and same episode', () => {
  const S = mk(); Q.pushBack(S, ep('a'), ep('b'), 3); Q.pushBack(S, ep('a'), ep('a'), 60); Q.pushBack(S, null, ep('b'), 60);
  assert.equal(S.backStack.length, 0);
});
test('pushBack keeps newest first, dedupes, caps at 10', () => {
  const S = mk();
  for (let i = 0; i < 14; i++) Q.pushBack(S, ep('e' + i), ep('e' + (i + 1)), 30 + i);
  assert.equal(S.backStack.length, 10); assert.equal(S.backStack[0].ep.id, 'e13'); assert.equal(S.backStack[0].pos, 43);
  Q.pushBack(S, ep('e13'), ep('z'), 99); assert.equal(S.backStack.filter(b => b.ep.id === 'e13').length, 1);
});
test('back restores position', () => {
  const S = mk(); Q.pushBack(S, ep('a'), ep('b'), 120);
  const b = Q.back(S); assert.equal(b.ep.id, 'a'); assert.equal(b.pos, 120); assert.equal(Q.back(S), null);
});
test('resumeAt: explicit, resume point, finished restarts', () => {
  const S = mk(); S.history.a = { pos: 300, done: false }; S.history.b = { pos: 0, done: true };
  assert.equal(Q.resumeAt(S, ep('a')), 300); assert.equal(Q.resumeAt(S, ep('a'), 10), 10);
  S.history.b.pos = 900; assert.equal(Q.resumeAt(S, ep('b')), 0); assert.equal(Q.resumeAt(S, ep('new')), 0);
});
