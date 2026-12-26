const test = require('node:test'), assert = require('node:assert');
const A = require('../ask.js');
const ep = { show: 'Batch Notes', title: 'YC S26 ep1', desc: '<p>Pricing &amp; <b>growth</b></p>' };
test('request has system + user messages with episode context and question', () => {
  const r = A.buildRequest('  What is PMF? ', ep, 125, false);
  assert.equal(r.messages.length, 2);
  const u = r.messages[1].content;
  assert.match(u, /Show: Batch Notes/); assert.match(u, /Position: 2:05/); assert.match(u, /Question: What is PMF\?$/);
});
test('html in description is stripped', () => { assert.match(A.buildRequest('q', ep, 0, false).messages[1].content, /Pricing & growth/); });
test('private episode details never reach the request', () => {
  const s = JSON.stringify(A.buildRequest('q', ep, 10, true)); assert.ok(!/Batch Notes|YC S26|Pricing/.test(s));
});
test('no episode playing', () => { assert.match(A.buildRequest('q', null, 0, false).messages[1].content, /No episode playing/); });
test('description capped at 2500 chars', () => {
  const c = A.context({ show: 's', title: 't', desc: 'x'.repeat(9000) }, 0, false); assert.ok(c.length < 2600);
});
test('mmss handles hours and bad input', () => { assert.equal(A.mmss(3725), '1:02:05'); assert.equal(A.mmss(NaN), '0:00'); });
test('parseAnswer success, empty, and error bodies', () => {
  assert.deepEqual(A.parseAnswer({ choices: [{ message: { content: ' Hi. ' } }] }), { ok: true, text: 'Hi.' });
  assert.equal(A.parseAnswer({ choices: [{ message: { content: '  ' } }] }).ok, false);
  assert.equal(A.parseAnswer({ error: { message: 'bad key' } }).text, 'Sorry, bad key');
  assert.equal(A.parseAnswer(null).text, 'Sorry, no answer.');
});
