// Run: node --test listen/test/   (Node 18+)
const test = require('node:test'); const assert = require('node:assert');
const L = require('../sync.js');
const ep = (id, lens = 'work') => ({ id, title: 'T' + id, show: 'S', lens });
const base = () => ({ current: null, queue: [], history: {}, notes: [], subs: [], backStack: [],
  lenses: [{ id: 'work', name: 'Work' }, { id: 'personal', name: 'Personal' }, { id: 'private', name: 'Private', private: true }],
  settings: { wake: 'hark', key: 'sk-secret' } });

test('newer local position is kept (old Restore overwrote it)', () => {
  const mac = base(); mac.history.a = { pos: 900, last: 2000, lens: 'work' };
  const phone = base(); phone.history.a = { pos: 100, last: 1000, lens: 'work' };
  L.merge(mac, L.exportable(phone));
  assert.equal(mac.history.a.pos, 900);
});
test('newer remote position wins and new episodes arrive', () => {
  const mac = base(); mac.history.a = { pos: 100, last: 1000, lens: 'work' };
  const phone = base(); phone.history.a = { pos: 1500, last: 3000, done: false, lens: 'work' }; phone.history.b = { pos: 5, last: 3001, lens: 'personal' };
  const st = L.merge(mac, L.exportable(phone));
  assert.equal(mac.history.a.pos, 1500); assert.ok(mac.history.b); assert.equal(st.history, 2);
});
test('queue: the device that changed it last wins', () => {
  const phone = base(); phone.queue = [ep('x'), ep('y')]; L.stamp(phone, 5000);
  const mac = base(); mac.queue = [ep('z')]; L.stamp(mac, 4000);
  L.merge(mac, L.exportable(phone)); assert.deepEqual(mac.queue.map(e => e.id), ['x', 'y']);
  const mac2 = base(); mac2.queue = [ep('z')]; L.stamp(mac2, 6000);
  L.merge(mac2, L.exportable(phone)); assert.deepEqual(mac2.queue.map(e => e.id), ['z']);
});
test('fresh empty device never wipes the real queue', () => {
  const phone = base(); phone.queue = [ep('x')]; phone.current = ep('c'); L.stamp(phone, 1000);
  const mac = base(); L.stamp(mac, 9999); // opened later, empty
  assert.equal(mac.queueTs, 0);
  L.merge(mac, L.exportable(phone));
  assert.deepEqual(mac.queue.map(e => e.id), ['x']); assert.equal(mac.current.id, 'c');
});
test('stamp only moves when the queue actually changes', () => {
  const s = base(); s.queue = [ep('a')]; L.stamp(s, 100); L.stamp(s, 200); assert.equal(s.queueTs, 100);
  s.queue.push(ep('b')); L.stamp(s, 300); assert.equal(s.queueTs, 300);
});
test('notes, follows and lenses union without duplicates', () => {
  const mac = base(); mac.notes = [{ id: 1, ts: 1, text: 'a', lens: 'work' }]; mac.subs = [{ id: 7, lens: 'work' }];
  const phone = base(); phone.notes = [{ id: 1, ts: 1, text: 'a', lens: 'work' }, { id: 2, ts: 5, text: 'b', lens: 'work' }];
  phone.subs = [{ id: '7', lens: 'work' }, { id: 8, lens: 'work' }]; phone.lenses.push({ id: 'gym', name: 'Gym' });
  L.merge(mac, L.exportable(phone));
  assert.deepEqual(mac.notes.map(n => n.id), [2, 1]); assert.equal(mac.subs.length, 2);
  assert.ok(mac.lenses.find(l => l.id === 'gym')); assert.equal(mac.lenses.length, 4);
});
test('export leaves out API key and Private-lens items', () => {
  const s = base(); s.history.p = { pos: 1, last: 1, lens: 'private' }; s.history.w = { pos: 1, last: 1, lens: 'work' };
  s.notes = [{ id: 1, ts: 1, lens: 'private' }]; s.queue = [ep('q', 'private')]; s.current = ep('p', 'private');
  const x = L.exportable(s);
  assert.equal(x.settings.key, ''); assert.deepEqual(Object.keys(x.history), ['w']);
  assert.equal(x.notes.length, 0); assert.equal(x.queue.length, 0); assert.equal(x.current, null);
  assert.equal(L.exportable(s, { includePrivate: true }).notes.length, 1);
});
test('current episode is removed from the merged queue', () => {
  const phone = base(); phone.current = ep('a'); L.stamp(phone, 50);
  const mac = base(); mac.queue = [ep('a'), ep('b')]; L.stamp(mac, 10);
  L.merge(mac, L.exportable(phone)); assert.deepEqual(mac.queue.map(e => e.id), ['b']);
});
test('rejects junk', () => { assert.throws(() => L.merge(base(), { hello: 1 })); });
test('sync link round-trips (gzip + base64url) and stays link-sized', async () => {
  const s = base();
  for (let i = 0; i < 200; i++) s.history['e' + i] = { pos: i * 10, last: 1000 + i, lens: 'work', ep: { id: 'e' + i, title: 'Episode number ' + i + ' of a long podcast title', show: 'Some Show', url: 'https://example.com/audio/' + i + '.mp3' } };
  const x = L.exportable(s); const code = await L.encode(x);
  assert.match(code, /^[zj][A-Za-z0-9_-]+$/);
  const back = await L.decode('https://eeva6.github.io/night-shift-build-lab/listen/#sync=' + code);
  assert.deepEqual(back.history, x.history);
  console.log(`# 200-episode history: JSON ${JSON.stringify(x).length} chars -> link code ${code.length} chars`);
});
test('old "Copy my data" JSON still restores', async () => {
  const old = { history: { a: { pos: 3, last: 9 } }, notes: [] };
  const back = await L.decode(JSON.stringify(old)); const s = base(); L.merge(s, back); assert.equal(s.history.a.pos, 3);
});
