/* Listen ask-the-episode logic: pure functions (no DOM, no network). */
(function (root) {
  'use strict';
  const SYSTEM = 'You are a knowledgeable co-listener. The user is listening to a podcast, often while driving. Answer in 2 to 4 short spoken sentences, plain words, no lists. If you are unsure, say so. Do not pretend to be the podcast hosts.';
  const mmss = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const stripHtml = h => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  // Never send a Private-lens episode's details to the answer service.
  function context(ep, at, isPrivate) {
    if (!ep) return 'No episode playing.';
    if (isPrivate) return 'An episode is playing; its details are private and not shared.';
    return `Show: ${ep.show}\nEpisode: ${ep.title}\nPosition: ${mmss(at)}\nEpisode notes: ${stripHtml(ep.desc).slice(0, 2500)}`;
  }
  function buildRequest(question, ep, at, isPrivate) {
    return { model: 'gpt-4o-mini', messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: context(ep, at, isPrivate) + '\n\nQuestion: ' + String(question).trim() }] };
  }
  // Turn an API JSON body into spoken text; ok=false means "save the question, no answer".
  function parseAnswer(j) {
    const a = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (typeof a === 'string' && a.trim()) return { ok: true, text: a.trim() };
    return { ok: false, text: 'Sorry, ' + ((j && j.error && j.error.message) || 'no answer.') };
  }
  const api = { SYSTEM, buildRequest, parseAnswer, context, stripHtml, mmss };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ListenAsk = api;
})(typeof self !== 'undefined' ? self : this);
