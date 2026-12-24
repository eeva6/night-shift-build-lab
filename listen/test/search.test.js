const test = require('node:test'), assert = require('node:assert');
const S = require('../search.js');
const ep = (id, title, show, desc, date) => ({ id, url: 'u' + id, title, show, desc: desc || '', date: date || '2026-01-01' });
test('words drops stopwords and short words', () => assert.deepStrictEqual(S.words('The AI of podcasts'), ['podcasts']));
test('title match outranks description match', () => {
  const r = S.rank([ep(1, 'Cooking', 'Food', 'we discuss startup funding'), ep(2, 'Startup funding 101', 'Biz', '')], 'startup funding');
  assert.strictEqual(r[0].id, 2);
});
test('exact phrase in title gets bonus', () => {
  const r = S.rank([ep(1, 'Funding the startup', 'A'), ep(2, 'Startup funding', 'B')], 'startup funding');
  assert.strictEqual(r[0].id, 2);
});
test('whole word beats substring', () => {
  const a = S.score(ep(1, 'Cats', 'x', ''), 'cat'), b = S.score(ep(2, 'Scatter', 'x', ''), 'cat');
  assert.ok(a.score > b.score);
});
test('needs 2 matches for multi-word terms', () => {
  const r = S.rank([ep(1, 'Startup tips', 'x'), ep(2, 'Startup funding', 'x')], 'startup funding');
  assert.deepStrictEqual(r.map(e => e.id), [2]);
});
test('single-word term needs one match', () => assert.strictEqual(S.rank([ep(1, 'Robots', 'x')], 'robots').length, 1));
test('dedupes by id and url, ties newest first', () => {
  const r = S.rank([ep(1, 'Robots', 'x', '', '2026-01-01'), ep(1, 'Robots', 'x'), ep(3, 'Robots', 'x', '', '2026-02-01')], 'robots');
  assert.deepStrictEqual(r.map(e => e.id), [3, 1]);
});
test('empty term keeps all', () => assert.strictEqual(S.rank([ep(1, 'a', 'b')], '').length, 1));
