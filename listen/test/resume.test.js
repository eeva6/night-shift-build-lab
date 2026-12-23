const test = require('node:test'), assert = require('node:assert');
const R = require('../resume.js');
test('skipTarget clamps at 0 and before the end', () => {
  assert.equal(R.skipTarget(5, -15, 100), 0);
  assert.equal(R.skipTarget(95, 30, 100), 99);
  assert.equal(R.skipTarget(50, 30, 100), 80);
  assert.equal(R.skipTarget(10, 30, NaN), 40);
});
test('record marks done only within 30 s of end', () => {
  assert.equal(R.record(null, { duration: 100 }, 60, 100, 1).done, undefined);
  assert.equal(R.record(null, {}, 75, 100, 1).done, true);
  assert.equal(R.record(null, { duration: 100 }, 75, 0, 1).done, true);
});
test('record keeps existing fields and stamps time', () => {
  const h = R.record({ ep: 'x', lens: 'a' }, {}, 12, 200, 999);
  assert.deepEqual([h.ep, h.lens, h.pos, h.dur, h.last], ['x', 'a', 12, 200, 999]);
});
test('shouldSave throttles to 4 s unless forced', () => {
  assert.equal(R.shouldSave(false, 1000, 0), false);
  assert.equal(R.shouldSave(false, 4000, 0), true);
  assert.equal(R.shouldSave(true, 1, 0), true);
});
test('positionState rejects invalid, clamps position', () => {
  assert.equal(R.positionState(5, NaN, 1), null);
  assert.equal(R.positionState(5, 0, 1), null);
  assert.deepEqual(R.positionState(120, 100, 1.5), { duration: 100, position: 100, playbackRate: 1.5 });
  assert.equal(R.positionState(-3, 100, 0).playbackRate, 1);
});
test('startAt: explicit, resume with 3 s rewind, finished restarts', () => {
  assert.equal(R.startAt({ pos: 500 }, 20), 20);
  assert.equal(R.startAt({ pos: 500 }), 497);
  assert.equal(R.startAt({ pos: 500, done: true }), 0);
  assert.equal(R.startAt({ pos: 0.5 }), 0);
  assert.equal(R.startAt(undefined), 0);
  assert.equal(R.startAt({ pos: 2 }), 0 + Math.max(0, -1));
});
