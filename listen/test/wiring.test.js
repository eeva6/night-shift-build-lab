// Static wiring checks (no browser): index.html, sw.js and app.js agree.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const html = read('index.html'), sw = read('sw.js'), app = read('app.js');

test('every local script/css in index.html exists', () => {
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+?)(?:\?v=\d+)?"/g)].map(m => m[1]).filter(r => !/^(https?:|data:)/.test(r));
  assert.ok(refs.length > 5);
  for (const r of refs) assert.ok(fs.existsSync(path.join(dir, r)), 'missing ' + r);
});
test('?v= versions in index.html are all identical and match sw.js shell', () => {
  const vs = new Set([...html.matchAll(/\?v=(\d+)/g)].map(m => m[1]));
  assert.equal(vs.size, 1, 'mixed versions: ' + [...vs]);
  const v = [...vs][0];
  const swVs = new Set([...sw.matchAll(/\?v=(\d+)/g)].map(m => m[1]));
  assert.deepEqual([...swVs], [v]);
});
test('every versioned asset in index.html is cached by sw.js', () => {
  const assets = [...html.matchAll(/(?:src|href)="([^"]+\?v=\d+)"/g)].map(m => m[1]);
  for (const a of assets) assert.ok(sw.includes(a), 'sw.js shell lacks ' + a);
});
test('every static $("#id") in app.js exists in index.html', () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g), ...app.matchAll(/\bid="([^"$]+)"/g)].map(m => m[1])); // static ids plus ids app.js creates itself
  const used = [...app.matchAll(/\$\(\s*['"]#([A-Za-z][\w-]*)['"]\s*\)/g)].map(m => m[1]);
  assert.ok(used.length > 10);
  const missing = [...new Set(used)].filter(i => !ids.has(i));
  assert.deepEqual(missing, []);
});
test('pure modules parse (syntax check)', () => {
  for (const f of ['sync', 'voice', 'queue', 'resume', 'search', 'ask']) {
    new Function('window', 'self', 'module', read(f + '.js'));
    assert.ok(true);
  }
});
