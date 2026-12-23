/* Listen resume/progress logic: pure functions (no DOM, no audio element). */
(function (root) {
  'use strict';
  const DONE_TAIL = 30; // seconds from the end that count as finished
  // Clamp a skip so we never seek before 0 or past the last second.
  function skipTarget(cur, delta, dur) {
    const max = (dur && isFinite(dur) ? dur : 1e9) - 1;
    return Math.max(0, Math.min(max, cur + delta));
  }
  // Update a history entry for the current playback position; returns the entry.
  function record(h, ep, pos, dur, now) {
    h = h || { ep };
    h.pos = pos; h.dur = dur || (ep && ep.duration) || 0; h.last = now;
    if (h.dur && h.pos > h.dur - DONE_TAIL) h.done = true;
    return h;
  }
  // Throttle: write at most every 4 s unless forced.
  function shouldSave(force, now, lastSaved) { return !!force || now - lastSaved >= 4000; }
  // Media Session position state, or null when it would be invalid (iOS throws on bad values).
  function positionState(pos, dur, rate) {
    if (!isFinite(dur) || !(dur > 0) || !isFinite(pos)) return null;
    return { duration: dur, position: Math.max(0, Math.min(pos, dur)), playbackRate: rate > 0 ? rate : 1 };
  }
  // Where to start playing an episode: explicit, else resume point (rewound 3 s for context), 0 if finished or near start.
  function startAt(h, at) {
    if (at != null) return at;
    if (!h || h.done || !(h.pos > 1)) return 0;
    return Math.max(0, h.pos - 3);
  }
  const api = { skipTarget, record, shouldSave, positionState, startAt, DONE_TAIL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ListenResume = api;
})(typeof self !== 'undefined' ? self : this);
