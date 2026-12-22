/* Listen queue logic: pure functions on the state object S (queue, current, backStack, history). */
(function (root) {
  'use strict';
  // Add ep to the queue (dedupe by id); front = "play next".
  function add(S, m, front) {
    S.queue = S.queue.filter(q => q.id !== m.id);
    front ? S.queue.unshift(m) : S.queue.push(m);
    return S;
  }
  // Remember the episode being left so Back can return to it (needs >5 s of listening; max 10).
  function pushBack(S, cur, ep, pos) {
    if (!cur || cur.id === ep.id || pos <= 5) return S;
    S.backStack = [{ ep: cur, pos }, ...S.backStack.filter(b => b.ep.id !== cur.id && b.ep.id !== ep.id)].slice(0, 10);
    return S;
  }
  // Take the next episode from the queue; mark current done if within 30 s of the end.
  function advance(S, pos, dur) {
    if (S.current) { const h = S.history[S.current.id]; if (h && dur && pos > dur - 30) h.done = true; }
    return S.queue.shift() || null;
  }
  // Pop the most recent back entry.
  function back(S) { return S.backStack.shift() || null; }
  // Starting position for an episode: explicit, else resume point, restarting if finished.
  function resumeAt(S, ep, at) {
    if (at != null) return at;
    const h = S.history[ep.id];
    return h && !h.done ? (h.pos || 0) : 0;
  }
  const api = { add, pushBack, advance, back, resumeAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ListenQueue = api;
})(typeof self !== 'undefined' ? self : this);
