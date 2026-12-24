/* Listen episode-search ranking: pure functions (no DOM, no network). */
(function (root) {
  'use strict';
  const STOP = new Set(['the', 'and', 'for', 'with', 'about', 'that', 'this', 'from']);
  function words(term) { return (term || '').toLowerCase().split(/[^a-z0-9']+/).filter(w => w.length > 2 && !STOP.has(w)); }
  function hasWord(text, w) { return new RegExp('(^|[^a-z0-9])' + w.replace(/[^a-z0-9']/g, '') + '([^a-z0-9]|$)').test(text); }
  // Score: title word 3, show word 2, description word 1 (whole-word; substring counts half), exact phrase in title +4.
  function score(ep, term) {
    const ws = words(term); if (!ws.length) return { score: 0, matched: 0, need: 0 };
    const t = (ep.title || '').toLowerCase(), s = (ep.show || '').toLowerCase(), d = (ep.desc || '').toLowerCase();
    let sc = 0, matched = 0;
    for (const w of ws) {
      let p = 0;
      if (hasWord(t, w)) p = 3; else if (hasWord(s, w)) p = 2; else if (hasWord(d, w)) p = 1;
      else if ((t + ' ' + s + ' ' + d).includes(w)) p = 0.5;
      if (p) matched++; sc += p;
    }
    const phrase = ws.join(' ');
    if (ws.length > 1 && t.includes(phrase)) sc += 4;
    return { score: sc, matched, need: Math.min(2, ws.length) };
  }
  // Drop dupes (same id or url), drop weak matches, rank by score then newest.
  function rank(eps, term) {
    const seen = new Set(), out = [];
    for (const e of eps) {
      if (seen.has(e.id) || seen.has(e.url)) continue; seen.add(e.id); seen.add(e.url);
      const r = score(e, term);
      if (r.need && r.matched < r.need) continue;
      out.push(Object.assign({}, e, { _score: r.score }));
    }
    return out.sort((a, b) => b._score - a._score || (b.date || '').localeCompare(a.date || ''));
  }
  const api = { words, score, rank };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ListenSearch = api;
})(typeof self !== 'undefined' ? self : this);
