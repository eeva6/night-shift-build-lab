/* Listen sync: merge state between devices (iPhone <-> Mac) with no server.
   Pure functions, so they run in the browser and in Node tests (test/sync.test.js). */
(function (root) {
  'use strict';
  const qSig = q => (q || []).map(e => e && e.id).join('|');

  // Call before every save: stamps when the queue / current episode last changed on this device.
  function stamp(S, now) {
    now = now || Date.now();
    // First run on a device: an empty queue/current gets time 0 so it never beats real data from the other device.
    const sig = qSig(S.queue);
    if (S._qSig === undefined) { S._qSig = sig; S.queueTs = S.queueTs || (sig ? now : 0); }
    else if (sig !== S._qSig) { S._qSig = sig; S.queueTs = now; }
    const cur = S.current ? S.current.id : '';
    if (S._curId === undefined) { S._curId = cur; S.currentTs = S.currentTs || (cur ? now : 0); }
    else if (cur !== S._curId) { S._curId = cur; S.currentTs = now; }
    return S;
  }

  // What leaves the device: no API key, no imported files, no Private-lens items unless asked.
  function exportable(S, opts) {
    opts = opts || {};
    const priv = new Set((S.lenses || []).filter(l => l.private).map(l => l.id));
    const keep = x => opts.includePrivate || !priv.has(x && x.lens);
    const history = {};
    for (const k in S.history || {}) if (keep(S.history[k])) history[k] = S.history[k];
    const curPriv = S.current && S.history && S.history[S.current.id] && !keep(S.history[S.current.id]);
    return {
      v: 1, exported: Date.now(),
      current: curPriv ? null : S.current, currentTs: S.currentTs || 0,
      queue: (S.queue || []).filter(keep), queueTs: S.queueTs || 0,
      history, notes: (S.notes || []).filter(keep), subs: (S.subs || []).filter(keep),
      lenses: S.lenses || [], backStack: (S.backStack || []).filter(b => keep(b.ep)),
      settings: Object.assign({}, S.settings || {}, { key: '' })
    };
  }

  // Merge incoming data x into local state S (mutates and returns S).
  // Rules: per-episode history (position, finished) -> the newer `last` wins;
  // notes, subs, lenses -> union by id; queue + current -> whichever device changed it last.
  function merge(S, x) {
    if (!x || typeof x !== 'object' || (!x.history && !x.queue && !x.notes)) throw new Error('Not Listen data');
    S.history = S.history || {};
    const stats = { history: 0, notes: 0, subs: 0, queue: false, current: false };
    for (const k in x.history || {}) {
      const a = S.history[k], b = x.history[k];
      if (!b) continue;
      if (!a || (b.last || 0) > (a.last || 0)) { S.history[k] = Object.assign({}, b); stats.history++; }
    }
    const nIds = new Set((S.notes || []).map(n => n.id));
    const newNotes = (x.notes || []).filter(n => n && !nIds.has(n.id));
    S.notes = [...(S.notes || []), ...newNotes].sort((a, b) => (b.ts || 0) - (a.ts || 0)); stats.notes = newNotes.length;
    const sIds = new Set((S.subs || []).map(s => String(s.id)));
    const newSubs = (x.subs || []).filter(s => s && !sIds.has(String(s.id)));
    S.subs = [...(S.subs || []), ...newSubs]; stats.subs = newSubs.length;
    const lIds = new Set((S.lenses || []).map(l => l.id));
    S.lenses = [...(S.lenses || []), ...(x.lenses || []).filter(l => l && !lIds.has(l.id))];
    if (Array.isArray(x.queue) && (x.queueTs || 0) > (S.queueTs || 0)) { S.queue = x.queue.slice(); S.queueTs = x.queueTs; S._qSig = qSig(S.queue); stats.queue = true; }
    if ((x.currentTs || 0) > (S.currentTs || 0) && x.current) { S.current = x.current; S.currentTs = x.currentTs; S._curId = x.current.id; stats.current = true; }
    if (S.current) S.queue = (S.queue || []).filter(q => q.id !== S.current.id);
    return stats;
  }

  // Compact link-safe code: gzip (when available) + base64url. Prefix tells the decoder which.
  const b64u = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = str => { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; const s = atob(str); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
  async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function encode(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'function') return 'z' + b64u(await pipe(raw, new CompressionStream('gzip')));
    return 'j' + b64u(raw);
  }
  async function decode(code) {
    code = String(code || '').trim();
    const m = code.match(/[#&?]sync=([A-Za-z0-9_-]+)/); if (m) code = m[1];
    if (code[0] === '{') return JSON.parse(code); // old "Copy my data" JSON still works
    const kind = code[0], body = unb64u(code.slice(1));
    const bytes = kind === 'z' ? await pipe(body, new DecompressionStream('gzip')) : body;
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  const api = { stamp, exportable, merge, encode, decode };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.ListenSync = api;
})(typeof self !== 'undefined' ? self : this);
