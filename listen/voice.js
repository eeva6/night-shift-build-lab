/* Listen voice: wake-word + command parsing as pure functions (browser and Node tests: test/voice.test.js). */
(function (root) {
  'use strict';
  const HARK_ALTS = "hark|harke|harks|hark's|heart|hearts|hawk|hawks|hock|hulk|hard|hart|harp|hurt|hack|hawke|haak";
  function wakeRe(wake) {
    const w = (wake || 'hark').toLowerCase().replace(/[^a-z ]/g, '') || 'hark';
    const alts = w === 'hark' ? HARK_ALTS : w;
    return new RegExp(`\\b(?:hey |okay |ok )?(?:${alts})\\b[,.!]?\\s*(.*)$`, 'i');
  }
  // -> {type:'ignore'} | {type:'arm'} | {type:'command', cmd}
  function parseSpeech(raw, wake, armed) {
    const t = String(raw || '').trim(); const m = t.match(wakeRe(wake));
    if (m) { const cmd = m[1].trim(); return cmd ? { type: 'command', cmd } : { type: 'arm' }; }
    if (armed) return t ? { type: 'command', cmd: t } : { type: 'ignore' };
    return { type: 'ignore' };
  }
  const numWords = { ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60, 'a minute': 60, 'one minute': 60, 'two minutes': 120 };
  function secondsIn(c, dflt) {
    const n = c.match(/(\d+)\s*(second|sec|minute|min)?/);
    if (n) return +n[1] * (/min/.test(n[2] || '') ? 60 : 1);
    for (const k in numWords) if (c.includes(k)) return numWords[k];
    return dflt;
  }
  // -> intent {type, ...}; the app executes it.
  function parseCommand(original, settings) {
    settings = settings || {}; const c = String(original).toLowerCase().trim();
    if (/^(save|bookmark|remember|note|mark)\b/.test(c))
      return { type: 'note', text: original.replace(/^(save|bookmark|remember|note|mark)( that| this| a note| note)?( that)?[,:.]?\s*/i, '') };
    if (/(go back to|what i was playing|previous episode|undo)/.test(c)) return { type: 'goBack' };
    if (/^(back|rewind|go back|skip back)/.test(c)) return { type: 'skip', seconds: -secondsIn(c, settings.back || 15) };
    if (/^(forward|skip ahead|fast forward|skip forward|ahead)/.test(c)) return { type: 'skip', seconds: secondsIn(c, settings.fwd || 30) };
    if (/^(next|skip episode|skip this)/.test(c)) return { type: 'next' };
    if (/^(pause|stop|hold on|wait)/.test(c)) return { type: 'pause' };
    if (/^(play|resume|continue|keep going)/.test(c)) return { type: 'play' };
    if (/^(faster|speed up)/.test(c)) return { type: 'speed', delta: 0.25 };
    if (/^(slower|slow down)/.test(c)) return { type: 'speed', delta: -0.25 };
    if (/^(find|search|look for|look up)\b/.test(c)) {
      const term = original.replace(/^(find|search( for)?|look for|look up)\s*(me\s*)?(some\s*)?(podcasts?|episodes?|shows?)?\s*(about|on|for)?\s*/i, '').replace(/[.?!]$/, '');
      if (term) return { type: 'search', term };
    }
    if (/^(recommend|suggest|make|build|create|generate)\b/.test(c)) return { type: 'request', text: original };
    return { type: 'ask', question: original.replace(/^(ask|question)[,:]?\s*/i, '') };
  }
  const api = { wakeRe, parseSpeech, parseCommand, secondsIn };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.ListenVoice = api;
})(typeof self !== 'undefined' ? self : this);
