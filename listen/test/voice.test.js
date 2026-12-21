const test = require('node:test'), assert = require('node:assert');
const V = require('../voice.js');
const cmd = (s, armed) => V.parseSpeech(s, 'hark', armed);
test('wake word with soundalikes', () => {
  for (const w of ['hark', 'Hark,', 'hey hark', 'okay heart', 'hawk', 'hard', 'harp', 'hurt', 'hack', 'Hark!'])
    assert.deepEqual(cmd(w + ' pause'), { type: 'command', cmd: 'pause' }, w);
});
test('wake word alone arms; armed next phrase is a command', () => {
  assert.deepEqual(cmd('hark'), { type: 'arm' });
  assert.deepEqual(cmd('save that', true), { type: 'command', cmd: 'save that' });
});
test('no wake word is ignored (hosts talking)', () => {
  assert.deepEqual(cmd('welcome back to the show'), { type: 'ignore' });
  assert.deepEqual(cmd('this is hardly surprising'), { type: 'ignore' });
  assert.deepEqual(cmd('', true), { type: 'ignore' });
});
test('custom wake word', () => {
  assert.deepEqual(V.parseSpeech('computer next', 'Computer', false), { type: 'command', cmd: 'next' });
  assert.deepEqual(V.parseSpeech('hark next', 'computer', false), { type: 'ignore' });
});
const P = (s, set) => V.parseCommand(s, set || { back: 15, fwd: 30 });
test('commands', () => {
  assert.deepEqual(P('go back 30'), { type: 'skip', seconds: -30 });
  assert.deepEqual(P('rewind'), { type: 'skip', seconds: -15 });
  assert.deepEqual(P('skip back two minutes'), { type: 'skip', seconds: -120 });
  assert.deepEqual(P('skip ahead 1 minute'), { type: 'skip', seconds: 60 });
  assert.deepEqual(P('forward'), { type: 'skip', seconds: 30 });
  assert.equal(P('next').type, 'next'); assert.equal(P('pause').type, 'pause'); assert.equal(P('resume').type, 'play');
  assert.deepEqual(P('speed up'), { type: 'speed', delta: 0.25 });
  assert.deepEqual(P('slow down'), { type: 'speed', delta: -0.25 });
  assert.equal(P('go back to what I was playing').type, 'goBack');
});
test('note keeps original casing, strips lead-in', () => {
  assert.deepEqual(P('Save that, Call Maria about the grant'), { type: 'note', text: 'Call Maria about the grant' });
});
test('search and request and ask', () => {
  assert.deepEqual(P('find me podcasts about sleep.'), { type: 'search', term: 'sleep' });
  assert.equal(P('make a playlist for my run').type, 'request');
  assert.deepEqual(P('ask what did they say about tariffs?'), { type: 'ask', question: 'what did they say about tariffs?' });
  assert.equal(P('who is the guest').type, 'ask');
});
