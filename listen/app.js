/* Listen — personal podcast player (v0.1) */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const audio = $('#audio');
const KEY = 'listen.v1';

// ---------- state ----------
const blank = { current: null, queue: [], history: {}, backStack: [], notes: [], subs: [], files: [],
  settings: { wake: 'hark', back: 30, fwd: 30, key: '', speed: 1 } };
let S;
try { S = Object.assign(blank, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { S = blank; }
S.settings = Object.assign({}, blank.settings, S.settings || {});
let MIX = null, mixState = null;
const save = () => { if (window.ListenSync) ListenSync.stamp(S); localStorage.setItem(KEY, JSON.stringify(S)); };

// ---------- lenses (personas): each learns only from its own listening ----------
if (!S.lenses) {
  S.lenses = [{ id: 'work', name: 'Work' }, { id: 'personal', name: 'Personal' }, { id: 'private', name: 'Private', private: true }];
  Object.values(S.history).forEach(h => { if (!h.lens) h.lens = 'work'; });
  S.notes.forEach(n => { if (!n.lens) n.lens = 'work'; });
  S.subs.forEach(x => { if (!x.lens) x.lens = 'work'; });
  S.files.forEach(x => { if (!x.lens) x.lens = 'work'; });
}
const lensById = id => S.lenses.find(l => l.id === id);
const isPrivate = id => !!(lensById(id) || {}).private;
// Never reopen straight into a private lens.
if (!S.lens || isPrivate(S.lens)) S.lens = 'work';
const tagLens = () => S.lens === 'mix' ? 'personal' : S.lens;
const inLens = id => { id = id || 'work'; return S.lens === 'mix' ? !isPrivate(id) : id === S.lens; };
const lensName = id => id === 'mix' ? 'Mix' : (lensById(id) || {}).name || id;


// ---------- IndexedDB for imported audio ----------
const idb = new Promise((res, rej) => {
  const r = indexedDB.open('listen-files', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('f');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const idbPut = async (k, v) => { const db = await idb; return new Promise((res, rej) => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); };
const idbGet = async k => { const db = await idb; return new Promise((res, rej) => { const q = db.transaction('f').objectStore('f').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
const idbDel = async k => { const db = await idb; return new Promise(res => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').delete(k); t.oncomplete = res; }); };

// ---------- helpers ----------
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const strip = h => { const d = document.createElement('div'); d.innerHTML = h || ''; return d.textContent.trim(); };
const today = () => new Date().toISOString().slice(0, 10);
const posOf = ep => (S.history[ep.id] && S.history[ep.id].pos) || 0;
const epMin = ep => ({ id: ep.id, title: ep.title, show: ep.show, url: ep.url || '', fileKey: ep.fileKey || '', art: ep.art || '', duration: ep.duration || 0, date: ep.date || '', desc: (ep.desc || '').slice(0, 1200), collectionId: ep.collectionId || null, lens: ep.lens || (S.history[ep.id] && S.history[ep.id].lens) || undefined });
const toast = msg => { const v = $('#voiceStatus'); v.textContent = msg; v.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => { if (!listening) v.classList.add('hidden'); else v.textContent = listenLabel(); }, 3500); };

// ---------- tabs ----------
$$('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
function showTab(t) {
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + t));
  if (t === 'queue') renderQueue(); if (t === 'history') renderHistory(); if (t === 'notes') renderNotes(); if (t === 'foryou') renderForYou();
  window.scrollTo(0, 0);
}

// ---------- player ----------
let objectUrl = null, wantPlaying = false, lastSaved = 0, retryCount = 0;

async function srcFor(ep) {
  if (ep.fileKey) {
    const blob = await idbGet(ep.fileKey);
    if (!blob) throw new Error('File missing on this device');
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(blob); return objectUrl;
  }
  return ep.url;
}

async function playEpisode(ep, opts = {}) {
  if (!opts.fromMix) mixState = null;
  ep = epMin(ep);
  const cur = S.current;
  if (cur && cur.id !== ep.id && !opts.fromBack) {
    const p = audio.currentTime || posOf(cur);
    if (p > 5) { S.backStack = [{ ep: cur, pos: p }, ...S.backStack.filter(b => b.ep.id !== cur.id && b.ep.id !== ep.id)].slice(0, 10); }
  }
  if (cur) recordPos(true);
  S.current = ep; S.queue = S.queue.filter(q => q.id !== ep.id);
  touchHistory(ep);
  save(); renderNow(); renderBack();
  try { audio.src = await srcFor(ep); } catch (e) { toast(e.message); return; }
  const start = opts.at != null ? opts.at : posOf(ep);
  const h = S.history[ep.id]; const resumeAt = opts.at != null ? opts.at : ((h && h.done) ? 0 : start);
  audio.defaultPlaybackRate = audio.playbackRate = S.settings.speed || 1;
  const go = () => { try { if (resumeAt > 1) audio.currentTime = resumeAt; } catch {} };
  audio.addEventListener('loadedmetadata', go, { once: true });
  wantPlaying = opts.autoplay !== false;
  if (wantPlaying) $('#tCur').textContent = 'Loading…';
  if (wantPlaying) audio.play().catch(() => { wantPlaying = false; renderPlay(); });
  setMedia(ep);
}

function touchHistory(ep) {
  const h = S.history[ep.id] || { pos: 0, done: false, lens: ep.lens || tagLens() };
  if (!h.lens) h.lens = ep.lens || tagLens();
  S.history[ep.id] = Object.assign(h, { ep: epMin(ep), last: Date.now() });
}
function recordPos(force) {
  if (mixState && mixState.phase !== 'clip') return;
  if (!S.current || !isFinite(audio.currentTime)) return;
  const now = Date.now(); if (!force && now - lastSaved < 4000) return; lastSaved = now;
  const h = S.history[S.current.id] || { ep: S.current };
  h.pos = audio.currentTime; h.dur = audio.duration || S.current.duration || 0; h.last = now;
  if (h.dur && h.pos > h.dur - 30) h.done = true;
  S.history[S.current.id] = h; save();
  if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && isFinite(audio.duration)) {
    try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate }); } catch {}
  }
}
const skip = d => { if (!S.current) return; audio.currentTime = Math.max(0, Math.min((audio.duration || 1e9) - 1, audio.currentTime + d)); recordPos(true); };
const togglePlay = () => { if (!S.current) return; if (audio.paused) { wantPlaying = true; audio.play().catch(e => toast('Tap play again: ' + e.message)); } else { wantPlaying = false; audio.pause(); } };
function playNext() {
  if (mixState) return mixAdvance();
  if (S.current) { const h = S.history[S.current.id]; if (h && audio.duration && audio.currentTime > audio.duration - 30) h.done = true; }
  const n = S.queue.shift(); save();
  if (n) playEpisode(n); else { wantPlaying = false; toast('Queue finished'); }
}
function goBack() {
  const b = S.backStack.shift(); if (!b) return toast('Nothing to go back to');
  save(); playEpisode(b.ep, { at: b.pos, fromBack: true }); toast('Back to ' + b.ep.title);
}

audio.addEventListener('timeupdate', () => { if (mixState && mixState.phase !== 'clip') return renderTime(); recordPos(false); renderTime(); if (mixState && mixState.phase === 'clip' && audio.currentTime >= mixState.seg.end) mixAdvance(); });
audio.addEventListener('play', () => { renderPlay(); retryCount = 0; });
audio.addEventListener('pause', () => { recordPos(true); renderPlay(); });
audio.addEventListener('ended', () => { if (mixState && mixState.phase !== 'clip') return mixAdvance(); const h = S.history[S.current?.id]; if (h) { h.done = true; h.pos = 0; } save(); playNext(); });
audio.addEventListener('loadedmetadata', renderTime);
// Self-heal: if the stream stalls or errors while you meant to be playing, reload at the same spot.
const heal = why => {
  if (mixState && mixState.phase !== 'clip') return;
  if (!wantPlaying || !S.current || retryCount > 5) return;
  retryCount++; const at = audio.currentTime || posOf(S.current);
  setTimeout(async () => {
    if (!wantPlaying || !audio.paused && why !== 'error') return;
    try { audio.src = await srcFor(S.current); audio.addEventListener('loadedmetadata', () => { audio.currentTime = at; }, { once: true }); await audio.play(); } catch {}
  }, 2500);
};
audio.addEventListener('error', () => heal('error'));
audio.addEventListener('stalled', () => heal('stalled'));
document.addEventListener('visibilitychange', () => { if (document.hidden) recordPos(true); });
window.addEventListener('pagehide', () => recordPos(true));

// Lock screen / headphones / car controls
function setMedia(ep) {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const priv = isPrivate(ep.lens);
  ms.metadata = new MediaMetadata({ title: priv ? 'Listen' : ep.title, artist: priv ? '' : (ep.show || ''), album: 'Listen',
    artwork: [{ src: (!priv && ep.art) || new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
  set('play', () => { wantPlaying = true; audio.play(); });
  set('pause', () => { wantPlaying = false; audio.pause(); });
  set('stop', () => { wantPlaying = false; audio.pause(); });
  set('seekbackward', d => skip(-(d && d.seekOffset || S.settings.back)));
  set('seekforward', d => skip(d && d.seekOffset || S.settings.fwd));
  set('seekto', d => { if (d.seekTime != null) { audio.currentTime = d.seekTime; recordPos(true); } });
  // Leaving next/previous unset makes iPhone show the ±skip buttons on the lock screen.
  set('nexttrack', null); set('previoustrack', null);
}

// ---------- now playing UI ----------
const masked = ep => ep && isPrivate(ep.lens) && !isPrivate(S.lens);
function renderNow() {
  let ep = S.current;
  if (masked(ep)) ep = { title: 'Private episode', show: 'Switch to ' + lensName(ep.lens) + ' to see it', art: '', desc: '' };
  $('#npArt').src = (ep && ep.art) || 'icon-512.png';
  $('#npShow').textContent = ep ? ep.show : 'Nothing playing';
  $('#npTitle').textContent = ep ? ep.title : 'Pick something from For You, Discover, or History.';
  $('#npDesc').textContent = ep ? strip(ep.desc) : '';
  $('#speedBtn').textContent = (S.settings.speed || 1) + '×';
  renderPlay(); renderTime();
}
function renderPlay() { $('#playBtn').textContent = audio.paused ? '▶' : '❚❚'; $('#playBtn').setAttribute('aria-label', audio.paused ? 'Play' : 'Pause'); }
let seeking = false;
function renderTime() {
  const d = audio.duration || (S.current && S.current.duration) || 0, c = audio.currentTime || 0;
  $('#tCur').textContent = fmt(c); $('#tDur').textContent = '-' + fmt(d - c);
  if (!seeking) { $('#seek').max = Math.max(1, Math.floor(d)); $('#seek').value = Math.floor(c); }
}
$('#seek').oninput = () => { seeking = true; $('#tCur').textContent = fmt(+$('#seek').value); };
$('#seek').onchange = () => { audio.currentTime = +$('#seek').value; seeking = false; recordPos(true); };
$('#playBtn').onclick = togglePlay;
$('#back30').onclick = () => skip(-S.settings.back);
$('#fwd30').onclick = () => skip(S.settings.fwd);
$('#nextBtn').onclick = playNext;
$('#speedBtn').onclick = () => { const r = [1, 1.2, 1.5, 1.75, 2, 0.8]; const i = (r.indexOf(S.settings.speed) + 1) % r.length; S.settings.speed = r[i]; audio.defaultPlaybackRate = audio.playbackRate = r[i]; save(); renderNow(); };
$('#noteBtn').onclick = () => { const t = prompt('Note at ' + fmt(audio.currentTime) + ' (leave blank to just bookmark):'); if (t !== null) addNote(t, 'note'); };
$('#speakBtn').onclick = () => {
  if (!listening) startVoice();
  if (!SR) return;
  armedUntil = Date.now() + 9000; audio.volume = 0.3; toast('Go ahead: say a command or ask a question…');
  setTimeout(() => { if (Date.now() > armedUntil) audio.volume = 1; }, 9500);
};
$('#askBtn').onclick = () => { const t = prompt('Ask about this episode:'); if (t) ask(t); };
function renderBack() {
  const b = S.backStack[0];
  $('#backBanner').classList.toggle('hidden', !b);
  if (b) $('#backText').textContent = `Was playing: ${masked(b.ep) ? 'a private episode' : b.ep.title} · ${fmt(b.pos)}`;
}
$('#backBtn').onclick = goBack;

// ---------- list rendering ----------
function itemHTML(ep, extra = '') {
  const h = S.history[ep.id]; const p = h && (h.dur || ep.duration) ? Math.min(100, 100 * h.pos / (h.dur || ep.duration)) : 0;
  const sub = [ep.show, ep.date, ep.duration ? fmt(ep.duration) : ''].filter(Boolean).join(' · ');
  return `<li class="item" data-id="${esc(ep.id)}"><img src="${esc(ep.art || 'icon-180.png')}" alt="" loading="lazy">
    <div class="meta" data-act="play"><div class="t">${esc(ep.title)}</div><div class="s">${esc(sub)}${h && h.done ? ' · played' : ''}</div>${p > 1 && !(h && h.done) ? `<div class="prog"><i style="width:${p}%"></i></div>` : ''}</div>
    <div class="acts">${extra}</div></li>`;
}
const epIndex = new Map();
function bindList(ul, eps, handlers) {
  eps.forEach(e => epIndex.set(e.id, e));
  ul.onclick = ev => {
    const li = ev.target.closest('.item'); if (!li) return;
    const ep = epIndex.get(li.dataset.id); const act = ev.target.closest('[data-act]')?.dataset.act;
    if (!ep || !act) return;
    (handlers[act] || (() => {}))(ep, li);
  };
}
const addQ = (ep, front) => { S.queue = S.queue.filter(q => q.id !== ep.id); const m = epMin(ep); if (!m.lens) m.lens = tagLens(); front ? S.queue.unshift(m) : S.queue.push(m); save(); toast(front ? 'Playing next' : 'Added to queue'); };
const stdActs = `<button data-act="next" title="Play next">⤴</button><button data-act="q" title="Add to queue">＋</button>`;
const stdHandlers = { play: ep => { playEpisode(ep); showTab('now'); }, q: ep => addQ(ep), next: ep => addQ(ep, true) };

function renderQueue() {
  const ul = $('#queueList');
  const vis = S.queue.filter(q => inLens(q.lens)); const hidden = S.queue.length - vis.length;
  ul.innerHTML = vis.map(ep => itemHTML(ep, `<button data-act="up">↑</button><button data-act="rm">✕</button>`)).join('');
  $('#queueEmpty').classList.toggle('hidden', vis.length > 0);
  if (hidden) ul.innerHTML += `<p class="empty">${hidden} more from other lenses.</p>`;
  bindList(ul, vis, {
    play: ep => { playEpisode(ep); showTab('now'); },
    up: ep => { const i = S.queue.findIndex(q => q.id === ep.id); if (i > 0) { [S.queue[i - 1], S.queue[i]] = [S.queue[i], S.queue[i - 1]]; save(); renderQueue(); } },
    rm: ep => { S.queue = S.queue.filter(q => q.id !== ep.id); save(); renderQueue(); }
  });
}
$('#clearQueue').onclick = () => { if (confirm('Clear the queue?')) { S.queue = []; save(); renderQueue(); } };

function renderHistory() {
  const q = $('#histSearch').value.toLowerCase();
  const rows = Object.values(S.history).filter(h => h.ep && inLens(h.lens)).sort((a, b) => b.last - a.last)
    .filter(h => !q || (h.ep.title + ' ' + h.ep.show + ' ' + h.ep.desc).toLowerCase().includes(q));
  const ul = $('#histList');
  ul.innerHTML = rows.map(h => itemHTML(Object.assign({}, h.ep, { show: new Date(h.last).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (h.done ? '' : ' · at ' + fmt(h.pos)) + ' · ' + h.ep.show, date: '', duration: 0 }), `<button data-act="mv" title="Move to another lens">⇄</button><button data-act="q">＋</button><button data-act="rm">✕</button>`)).join('') || '<p class="empty">Nothing yet in ' + esc(lensName(S.lens)) + '.</p>';
  bindList(ul, rows.map(h => h.ep), { play: stdHandlers.play, q: stdHandlers.q, mv: ep => moveLens(S.history[ep.id], renderHistory), rm: ep => { delete S.history[ep.id]; save(); renderHistory(); } });
}
$('#histSearch').oninput = renderHistory;

// ---------- For You (Hark-built playlists) + files + subs ----------
let playlists = [];
async function loadPlaylists() {
  try { const get = f => fetch(f + '?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : []).catch(() => []); const [h, p] = await Promise.all([get('hark.json'), get('playlists.json')]); playlists = [...h, ...p]; if (!playlists.length) throw 0; localStorage.setItem('listen.pl', JSON.stringify(playlists)); }
  catch { try { playlists = JSON.parse(localStorage.getItem('listen.pl') || '[]'); } catch {} }
  if ($('#tab-foryou').classList.contains('active')) renderForYou();
}
function renderForYou() {
  const box = $('#playlists');
  box.innerHTML = playlists.map((p, i) => !inLens(p.lens || 'work') ? '' : `<div class="pl"><div class="row between"><div><h3>${esc(p.title)}</h3><div class="sub">${esc(p.why || '')} · ${p.episodes.length} episodes</div></div>
    <button class="pill strong" data-pl="${i}">Queue all</button></div><ul class="list" id="pl-${i}">${p.episodes.map(e => itemHTML(e, stdActs)).join('')}</ul></div>`).join('') || '';
  if (!box.innerHTML.trim()) box.innerHTML = '<p class="empty">No Hark playlists in ' + esc(lensName(S.lens)) + ' yet. They build from what you play here.</p>';
  playlists.forEach((p, i) => inLens(p.lens || 'work') && bindList($('#pl-' + i), p.episodes, stdHandlers));
  box.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => { playlists[+b.dataset.pl].episodes.forEach(e => addQ(e)); toast('Playlist queued'); });
  const fl = $('#filesList');
  const files = S.files.filter(f => inLens(f.lens));
  fl.innerHTML = files.map(e => itemHTML(e, `<button data-act="q">＋</button><button data-act="rm">✕</button>`)).join('');
  bindList(fl, files, { play: stdHandlers.play, q: stdHandlers.q, rm: async ep => { if (!confirm('Remove this file from the device?')) return; await idbDel(ep.fileKey); S.files = S.files.filter(f => f.id !== ep.id); save(); renderForYou(); } });
  const sl = $('#subsList');
  sl.innerHTML = S.subs.filter(x => inLens(x.lens)).map(s => `<li class="item"><img src="${esc(s.art)}" alt=""><div class="meta" data-sub="${s.id}"><div class="t">${esc(s.title)}</div><div class="s">${esc(s.artist || '')}</div></div><div class="acts"><button data-unsub="${s.id}">✕</button></div></li>`).join('') || '<p class="empty">Follow shows from Discover.</p>';
  sl.querySelectorAll('[data-sub]').forEach(m => m.onclick = () => { showTab('discover'); openShow(S.subs.find(s => s.id == m.dataset.sub)); });
  sl.querySelectorAll('[data-unsub]').forEach(b => b.onclick = () => { S.subs = S.subs.filter(s => s.id != b.dataset.unsub); save(); renderForYou(); });
}
$('#fileInput').onchange = async e => {
  for (const f of e.target.files) {
    const id = 'file-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    await idbPut(id, f);
    const ep = { id, lens: tagLens(), fileKey: id, title: f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]/g, ' '), show: 'My files', date: today(), art: '' };
    const dur = await new Promise(res => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(0); a.src = URL.createObjectURL(f); });
    ep.duration = Math.round(dur || 0);
    S.files.unshift(ep);
  }
  save(); renderForYou(); toast('Imported'); e.target.value = '';
};

// ---------- Discover (Apple's open podcast catalog; episode-level search) ----------
let mode = 'episodes';
$$('.segbtn').forEach(b => b.onclick = () => { $$('.segbtn').forEach(x => x.classList.toggle('on', x === b)); mode = b.dataset.mode; if ($('#searchInput').value) search(); });
$('#searchForm').onsubmit = e => { e.preventDefault(); search(); };
const itEp = r => ({ id: 'it-' + r.trackId, title: r.trackName, show: r.collectionName, url: r.episodeUrl, date: (r.releaseDate || '').slice(0, 10), duration: Math.round((r.trackTimeMillis || 0) / 1000), art: r.artworkUrl600 || r.artworkUrl160 || r.artworkUrl60, desc: r.description || r.shortDescription || '', collectionId: r.collectionId });
async function search() {
  const term = $('#searchInput').value.trim(); if (!term) return; $('#discoverHome').classList.add('hidden');
  $('#showHeader').innerHTML = ''; const ul = $('#results'); ul.innerHTML = '<p class="empty">Searching…</p>';
  const u = 'https://itunes.apple.com/search?media=podcast&limit=40&term=' + encodeURIComponent(term) + (mode === 'episodes' ? '&entity=podcastEpisode' : '');
  try {
    const j = await (await fetch(u)).json();
    if (mode === 'episodes') {
      const words = term.toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const seenIds = new Set();
      const eps = j.results.filter(r => r.episodeUrl).map(itEp).filter(e => { if (seenIds.has(e.id) || seenIds.has(e.url)) return false; seenIds.add(e.id); seenIds.add(e.url); return true; })
        .map(e => { const hay = (e.title + ' ' + e.show + ' ' + e.desc).toLowerCase(); e._score = words.filter(w => hay.includes(w)).length; return e; })
        .filter(e => !words.length || e._score >= Math.min(2, words.length))
        .sort((a, b) => b._score - a._score || b.date.localeCompare(a.date));
      ul.innerHTML = eps.map(e => itemHTML(e, stdActs)).join('') || '<p class="empty">No episodes found.</p>';
      bindList(ul, eps, stdHandlers);
    } else {
      const shows = j.results.filter(r => r.feedUrl || r.collectionId);
      ul.innerHTML = shows.map(s => `<li class="item"><img src="${esc(s.artworkUrl600 || s.artworkUrl100)}" alt=""><div class="meta" data-show="${s.collectionId}"><div class="t">${esc(s.collectionName)}</div><div class="s">${esc(s.artistName)} · ${s.trackCount || ''} episodes</div></div></li>`).join('') || '<p class="empty">No shows found.</p>';
      ul.onclick = ev => { const m = ev.target.closest('[data-show]'); if (!m) return; const s = shows.find(x => x.collectionId == m.dataset.show); openShow({ id: s.collectionId, title: s.collectionName, artist: s.artistName, art: s.artworkUrl600 || s.artworkUrl100 }); };
    }
  } catch (e) { ul.innerHTML = '<p class="empty">Search failed. Check your connection.</p>'; }
}
async function openShow(show) {
  $('#discoverHome').classList.add('hidden');
  const ul = $('#results'); ul.innerHTML = '<p class="empty">Loading episodes…</p>';
  const subbed = S.subs.some(s => s.id == show.id);
  $('#showHeader').innerHTML = `<div class="pl"><div class="row between"><div><h3>${esc(show.title)}</h3><div class="sub">${esc(show.artist || '')}</div></div><button id="subBtn" class="pill ${subbed ? '' : 'strong'}">${subbed ? 'Following' : 'Follow'}</button></div></div>`;
  $('#subBtn').onclick = () => { if (S.subs.some(s => s.id == show.id)) S.subs = S.subs.filter(s => s.id != show.id); else S.subs.push(Object.assign({}, show, { lens: tagLens() })); save(); openShow(show); };
  try {
    const j = await (await fetch(`https://itunes.apple.com/lookup?id=${show.id}&media=podcast&entity=podcastEpisode&limit=60`)).json();
    const eps = j.results.filter(r => r.wrapperType === 'podcastEpisode' && r.episodeUrl).map(itEp);
    ul.innerHTML = eps.map(e => itemHTML(e, stdActs)).join('') || '<p class="empty">No episodes.</p>';
    bindList(ul, eps, stdHandlers);
  } catch { ul.innerHTML = '<p class="empty">Couldn\'t load episodes.</p>'; }
}

// ---------- Discover home: Hark's picks ----------
async function loadDiscover() {
  let d; try { d = await (await fetch('discover.json?t=' + Date.now(), { cache: 'no-store' })).json(); localStorage.setItem('listen.disc', JSON.stringify(d)); } catch { try { d = JSON.parse(localStorage.getItem('listen.disc') || 'null'); } catch {} }
  if (!d) return;
  $('#chips').innerHTML = (d.chips || []).map(c => `<button class="pill chip">${esc(c)}</button>`).join('');
  $('#chips').querySelectorAll('.chip').forEach(b => b.onclick = () => { $('#searchInput').value = b.textContent; search(); });
  window._disc = d; $('#discRows').innerHTML = d.rows.map((r, i) => !inLens(r.lens || 'work') ? '' : `<h3 class="rowtitle">${esc(r.title)}</h3><ul class="list" id="dr-${i}">${r.episodes.map(e => itemHTML(e, stdActs)).join('')}</ul>`).join('');
  d.rows.forEach((r, i) => inLens(r.lens || 'work') && bindList($('#dr-' + i), r.episodes, stdHandlers));
  if (!$('#discRows').innerHTML.trim()) $('#discRows').innerHTML = '<p class="empty">Search anything. Picks for ' + esc(lensName(S.lens)) + ' build from what you play here.</p>';
}
$('#searchInput').addEventListener('input', () => { if (!$('#searchInput').value.trim()) { $('#results').innerHTML = ''; $('#showHeader').innerHTML = ''; $('#discoverHome').classList.remove('hidden'); } });

// ---------- Notes + daily/weekly learnings ----------
function addNote(text, kind = 'note', answer = '') {
  const ep = S.current;
  const n = { id: Date.now(), ts: Date.now(), lens: (ep && ep.lens) || tagLens(), kind, text: (text || '').trim(), answer, pos: audio.currentTime || 0,
    ep: ep ? { id: ep.id, title: ep.title, show: ep.show } : null };
  S.notes.unshift(n); save(); toast(kind === 'question' ? 'Question saved' : 'Note saved at ' + fmt(n.pos));
  if ($('#tab-notes').classList.contains('active')) renderNotes();
  return n;
}
function renderNotes() {
  const box = $('#notesList'); let html = '', day = '';
  for (const n of S.notes.filter(x => inLens(x.lens))) {
    const d = new Date(n.ts).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
    if (d !== day) { html += `<div class="day">${esc(d)}</div>`; day = d; }
    html += `<div class="note" data-n="${n.id}"><div class="s">${n.ep ? esc(n.ep.show + ' — ' + n.ep.title) + ' · ' + fmt(n.pos) : ''}</div>
      <div class="${n.kind === 'question' ? 'q' : ''}">${n.kind === 'question' ? 'Q: ' : n.kind === 'request' ? 'For Hark: ' : ''}${esc(n.text || '(bookmark)')}</div>
      ${n.answer ? `<div class="s">A: ${esc(n.answer)}</div>` : ''}
      <div class="row" style="margin-top:6px">${n.ep ? '<button class="pill" data-jump>Play from here</button>' : ''}<button class="pill" data-edit>Edit</button><button class="pill" data-del>Delete</button></div></div>`;
  }
  box.innerHTML = html || '<p class="empty">Say "Hark, save that" while listening, or tap ＋ Note.</p>';
  box.onclick = e => {
    const card = e.target.closest('[data-n]'); if (!card) return; const n = S.notes.find(x => x.id == card.dataset.n);
    if (e.target.hasAttribute('data-del')) { S.notes = S.notes.filter(x => x !== n); save(); renderNotes(); }
    if (e.target.hasAttribute('data-edit')) { const t = prompt('Edit note', n.text); if (t !== null) { n.text = t; save(); renderNotes(); } }
    if (e.target.hasAttribute('data-jump')) { const h = S.history[n.ep.id]; const ep = (h && h.ep) || S.files.find(f => f.id === n.ep.id); if (ep) { playEpisode(ep, { at: Math.max(0, n.pos - 15) }); showTab('now'); } }
  };
}
function digest(days) {
  const since = Date.now() - days * 864e5;
  const notes = S.notes.filter(n => n.ts >= since && inLens(n.lens) && !isPrivate(n.lens)).reverse();
  const played = Object.values(S.history).filter(h => h.last >= since && h.ep && inLens(h.lens) && !isPrivate(h.lens));
  let t = `${days === 1 ? "Today's" : "This week's"} listening notes\n\n`;
  if (played.length) t += 'Listened to:\n' + played.map(h => `• ${h.ep.show} — ${h.ep.title}${h.done ? '' : ` (to ${fmt(h.pos)})`}`).join('\n') + '\n\n';
  const by = {}; notes.forEach(n => { const k = n.ep ? `${n.ep.show} — ${n.ep.title}` : 'General'; (by[k] = by[k] || []).push(n); });
  for (const k in by) { t += k + '\n' + by[k].map(n => `• [${fmt(n.pos)}] ${n.kind === 'question' ? 'Q: ' : ''}${n.text || 'bookmark'}${n.answer ? `\n   A: ${n.answer}` : ''}`).join('\n') + '\n\n'; }
  return t.trim();
}
async function share(days) {
  const text = digest(days);
  if (navigator.share) { try { await navigator.share({ title: 'Listening notes', text }); return; } catch {} }
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { prompt('Copy your notes:', text); }
}
$('#shareDay').onclick = () => share(1);
$('#shareWeek').onclick = () => share(7);

// ---------- Ask the episode ----------
async function ask(question) {
  const ep = S.current; const at = audio.currentTime || 0;
  const wasPlaying = !audio.paused; wantPlaying = false; audio.pause();
  const key = S.settings.key;
  if (!key) { addNote(question, 'question', ''); toast('Saved. Hark will answer it in your notes.'); speak('Got it. I saved your question.', () => resume(wasPlaying)); return; }
  toast('Thinking…');
  try {
    const sys = 'You are a knowledgeable co-listener. The user is listening to a podcast, often while driving. Answer in 2 to 4 short spoken sentences, plain words, no lists. If you are unsure, say so. Do not pretend to be the podcast hosts.';
    const ctx = ep ? `Show: ${ep.show}\nEpisode: ${ep.title}\nPosition: ${fmt(at)}\nEpisode notes: ${strip(ep.desc).slice(0, 2500)}` : 'No episode playing.';
    const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'system', content: sys }, { role: 'user', content: ctx + '\n\nQuestion: ' + question }] }) });
    const j = await r.json(); const a = j.choices?.[0]?.message?.content?.trim() || ('Sorry, ' + (j.error?.message || 'no answer.'));
    addNote(question, 'question', a); speak(a, () => resume(wasPlaying));
  } catch (e) { addNote(question, 'question', ''); speak("I couldn't reach the answer service. I saved your question.", () => resume(wasPlaying)); }
}
function resume(was) { if (was && S.current) { wantPlaying = true; audio.play().catch(() => {}); } }
function speak(text, done) {
  if (!('speechSynthesis' in window)) { done && done(); return; }
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.02;
  u.onend = () => done && done(); u.onerror = () => done && done(); speechSynthesis.speak(u);
}

// ---------- Hands-free voice ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false, armedUntil = 0;
const listenLabel = () => `Tap here to stop. Listening for "${S.settings.wake}"… say "${S.settings.wake}, save that", "${S.settings.wake}, go back 30", or ask a question.`;
function wakeRe() { const w = (S.settings.wake || 'hark').toLowerCase().replace(/[^a-z ]/g, ''); const alts = w === 'hark' ? "hark|harke|harks|hark's|heart|hearts|hawk|hawks|hock|hulk|hard|hart|harp|hurt|hack" : w; return new RegExp(`\\b(?:hey |okay |ok )?(?:${alts})\\b[,.!]?\\s*(.*)$`, 'i'); }
function startVoice() {
  if (!SR) { alert('Voice commands need Safari on iPhone or Mac, or Chrome. This browser does not support them.'); return; }
  rec = new SR(); rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true;
  rec.onresult = ev => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const tx = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) handleSpeech(tx); else interim += tx;
    }
    if (interim) { const v = $('#voiceStatus'); v.textContent = 'Heard: ' + interim.slice(-80); v.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => { if (listening) v.textContent = listenLabel(); }, 2500); }
  };
  rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stopVoice(); toast('Microphone permission is off.'); } };
  let startedAt = 0, quickEnds = 0;
  rec.onstart = () => { startedAt = Date.now(); };
  rec.onresult = (orig => ev => { quickEnds = 0; orig(ev); })(rec.onresult);
  rec.onend = () => {
    if (!listening) return;
    // If the mic keeps ending right away (permission prompts, iOS limits), back off and then give up
    // instead of re-prompting in a tight loop that blocks taps.
    quickEnds = (Date.now() - startedAt < 2500) ? quickEnds + 1 : 0;
    if (quickEnds >= 3) { stopVoice(); toast('Talk turned off: the mic kept stopping. Set Microphone to Allow for this site, then try again.'); return; }
    setTimeout(() => { if (listening) { try { rec.start(); } catch {} } }, [400, 1500, 4000][quickEnds] || 4000);
  };
  try { rec.start(); listening = true; startedAt = Date.now(); } catch (e) { toast('Could not start the mic.'); return; }
  $('#voiceBtn').setAttribute('aria-pressed', 'true'); $('#voiceBtn').textContent = '🎙 Listening';
  $('#voiceStatus').textContent = listenLabel(); $('#voiceStatus').classList.remove('hidden');
  if (!wakeLock && typeof lockOn === 'function') lockOn();
}
function stopVoice() { listening = false; armedUntil = 0; audio.volume = 1; if (wakeLock && !S.settings.awake) { wakeLock.release(); } try { rec && rec.stop(); } catch {} $('#voiceBtn').setAttribute('aria-pressed', 'false'); $('#voiceBtn').textContent = '🎙 Talk'; $('#voiceStatus').classList.add('hidden'); }
$('#voiceBtn').onclick = () => listening ? stopVoice() : startVoice();
$('#voiceStatus').onclick = () => { if (listening) stopVoice(); };

function handleSpeech(raw) {
  let t = raw.trim(); const m = t.match(wakeRe());
  let cmd;
  if (m) { cmd = m[1].trim(); if (!cmd) { armedUntil = Date.now() + 7000; audio.volume = 0.35; toast('Yes?'); return; } }
  else if (Date.now() < armedUntil) cmd = t;
  else return; // ignore everything without the wake word (including the hosts)
  armedUntil = 0; audio.volume = 1; runCommand(cmd.toLowerCase(), cmd);
}
const numWords = { ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60, 'a minute': 60, 'one minute': 60, 'two minutes': 120 };
function secondsIn(c, dflt) { const n = c.match(/(\d+)\s*(second|sec|minute|min)?/); if (n) return +n[1] * (/min/.test(n[2] || '') ? 60 : 1); for (const k in numWords) if (c.includes(k)) return numWords[k]; return dflt; }
function runCommand(c, original) {
  if (/^(save|bookmark|remember|note|mark)\b/.test(c)) {
    const text = original.replace(/^(save|bookmark|remember|note|mark)( that| this| a note| note)?( that)?[,:.]?\s*/i, '');
    addNote(text, 'note'); return;
  }
  if (/(go back to|what i was playing|previous episode|undo)/.test(c)) return goBack();
  if (/^(back|rewind|go back|skip back)/.test(c)) return skip(-secondsIn(c, S.settings.back));
  if (/^(forward|skip ahead|fast forward|skip forward|ahead)/.test(c)) return skip(secondsIn(c, S.settings.fwd));
  if (/^(next|skip episode|skip this)/.test(c)) return playNext();
  if (/^(pause|stop|hold on|wait)/.test(c)) { wantPlaying = false; audio.pause(); return; }
  if (/^(play|resume|continue|keep going)/.test(c)) { wantPlaying = true; audio.play(); return; }
  if (/^(faster|speed up)/.test(c)) { S.settings.speed = Math.min(2.5, (S.settings.speed || 1) + 0.25); audio.playbackRate = S.settings.speed; save(); renderNow(); return; }
  if (/^(slower|slow down)/.test(c)) { S.settings.speed = Math.max(0.75, (S.settings.speed || 1) - 0.25); audio.playbackRate = S.settings.speed; save(); renderNow(); return; }
  if (/^(find|search|look for|look up)\b/.test(c)) {
    const term = original.replace(/^(find|search( for)?|look for|look up)\s*(me\s*)?(some\s*)?(podcasts?|episodes?|shows?)?\s*(about|on|for)?\s*/i, '').replace(/[.?!]$/, '');
    if (term) { showTab('discover'); $('#searchInput').value = term; search(); toast('Searching: ' + term); return; }
  }
  if (/^(recommend|suggest|make|build|create|generate)\b/.test(c)) { addNote(original, 'request'); toast('Request saved for Hark. Tap Send to Hark in Notes.'); return; }
  return ask(original.replace(/^(ask|question)[,:]?\s*/i, ''));
}

// ---------- settings / data ----------
const bindSet = (id, k, num) => { const el = $(id); el.value = S.settings[k] ?? ''; el.onchange = () => { S.settings[k] = num ? (+el.value || 30) : el.value.trim(); save(); }; };
bindSet('#setWake', 'wake'); bindSet('#setBack', 'back', 1); bindSet('#setFwd', 'fwd', 1); bindSet('#setKey', 'key');
// ---------- sync between devices (no server: a private link you send yourself) ----------
const syncBase = () => location.href.split('#')[0];
$('#exportBtn').onclick = async () => {
  save();
  const code = await ListenSync.encode(ListenSync.exportable(S));
  const link = syncBase() + '#sync=' + code;
  if (navigator.share) { try { await navigator.share({ title: 'Listen sync', url: link }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(link); toast('Sync link copied. Open it on your other device.'); } catch { prompt('Copy this link and open it on your other device:', link); }
};
async function applySync(code) {
  try {
    const x = await ListenSync.decode(code);
    const st = ListenSync.merge(S, x); save(); renderNow(); renderBack(); renderLens && renderLens();
    toast(`Synced: ${st.history} episode positions, ${st.notes} notes${st.queue ? ', queue' : ''}${st.current ? ', now playing' : ''}`);
  } catch (e) { alert('That did not look like a Listen sync link.'); }
}
$('#importBtn').onclick = () => { const d = prompt('Paste the sync link (or old copied data) from your other device:'); if (d) applySync(d); };
if (/[#&]sync=/.test(location.hash)) { const h = location.hash; history.replaceState(null, '', syncBase()); setTimeout(() => applySync(h), 0); }

// ---------- keep screen on (only while this app is open) ----------
let wakeLock = null;
async function lockOn() {
  if (!('wakeLock' in navigator)) { toast('This browser cannot keep the screen on. Update iOS, or use Settings → Display → Auto-Lock.'); S.settings.awake = false; save(); renderAwake(); return; }
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch (e) { /* needs the page visible; retried on return */ }
}
function renderAwake() { $('#awakeBtn').setAttribute('aria-pressed', S.settings.awake ? 'true' : 'false'); }
$('#awakeBtn').onclick = async () => { S.settings.awake = !S.settings.awake; save(); renderAwake(); if (S.settings.awake) { await lockOn(); toast('Screen stays on while Listen is open'); } else if (wakeLock) { wakeLock.release(); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden && (S.settings.awake || listening) && !wakeLock) lockOn(); });
renderAwake(); if (S.settings.awake) lockOn();

// ---------- Daily Mix: Hark picks moments, Listen plays the real audio with short spoken intros ----------
async function loadMix() {
  try { MIX = await (await fetch('mix.json?t=' + Date.now(), { cache: 'no-store' })).json(); localStorage.setItem('listen.mix', JSON.stringify(MIX)); }
  catch { try { MIX = JSON.parse(localStorage.getItem('listen.mix') || 'null'); } catch {} }
  renderMix();
}
const mixFor = () => MIX && MIX.lenses && MIX.lenses[S.lens === 'mix' ? 'work' : S.lens];
function renderMix() {
  const box = $('#mixBox'); if (!box) return; const m = mixFor();
  if (!m) { box.innerHTML = `<div class="pl"><h3>Daily Mix</h3><p class="sub">${isPrivate(S.lens) ? 'Private lenses never get a Hark-built mix.' : 'No mix for ' + esc(lensName(S.lens)) + ' yet. Tell Hark what this lens is for and it starts building one.'}</p></div>`; return; }
  const mins = Math.round(((m.open.dur + m.close.dur) + m.segments.reduce((a, g) => a + g.intro.dur + (g.end - g.start), 0)) / 60);
  box.innerHTML = `<div class="pl"><div class="row between"><div><h3>Daily Mix</h3><div class="sub">${esc(m.date)} · ${m.segments.length} moments · about ${mins} min</div></div><button class="pill strong" id="mixPlay">▶ Play mix</button></div>
    <ul class="list" id="mixList">${m.segments.map((g, i) => `<li class="item" data-i="${i}"><img src="${esc(g.ep.art || 'icon-180.png')}" alt="" loading="lazy"><div class="meta" data-mx="${i}"><div class="t">${esc(g.ep.show)}</div><div class="s">${esc(g.ep.title)} · ${fmt(g.start)}–${fmt(g.end)}</div></div><div class="acts"><button data-full="${i}" title="Play the full episode">Full</button></div></li>`).join('')}</ul></div>`;
  $('#mixPlay').onclick = () => startMix(0, true);
  box.querySelectorAll('[data-mx]').forEach(b => b.onclick = () => startMix(+b.dataset.mx, false));
  box.querySelectorAll('[data-full]').forEach(b => b.onclick = () => { const g = m.segments[+b.dataset.full]; playEpisode(g.ep, { at: g.start }); showTab('now'); });
}
function mixClip(url, label) {
  wantPlaying = true; audio.src = url; audio.playbackRate = 1; audio.play().catch(() => {});
  $('#npShow').textContent = 'Daily Mix'; $('#npTitle').textContent = label; $('#npDesc').textContent = ''; $('#npArt').src = 'icon-512.png';
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: label, artist: 'Daily Mix', album: 'Listen' });
}
function startMix(i, withOpen) {
  const m = mixFor(); if (!m) return; if (S.current) recordPos(true);
  mixState = { m, i, phase: withOpen ? 'open' : 'intro', seg: m.segments[i] }; showTab('now');
  if (withOpen) mixClip(m.open.url, 'Welcome'); else mixClip(m.segments[i].intro.url, 'Up next: ' + m.segments[i].ep.show);
}
function mixAdvance() {
  const st = mixState; if (!st) return; const m = st.m;
  if (st.phase === 'open') { st.phase = 'intro'; st.seg = m.segments[st.i]; return mixClip(st.seg.intro.url, 'Up next: ' + st.seg.ep.show); }
  if (st.phase === 'intro') { st.phase = 'clip'; playEpisode(st.seg.ep, { at: st.seg.start, fromMix: true }); audio.playbackRate = S.settings.speed || 1; return; }
  if (st.phase === 'clip') {
    recordPos(true); st.i++;
    if (st.i < m.segments.length) { st.phase = 'intro'; st.seg = m.segments[st.i]; return mixClip(st.seg.intro.url, 'Up next: ' + st.seg.ep.show); }
    st.phase = 'close'; return mixClip(m.close.url, "That's the mix");
  }
  mixState = null; wantPlaying = false; toast('Mix finished'); renderNow();
}

// ---------- Send to Hark: what you listened to, noted, asked and requested (never Private) ----------
$('#sendHark').onclick = async () => {
  const since = S.lastHarkSend || 0; const shareOf = id => { const l = lensById(id || 'work'); return !l || l.private ? 'none' : (l.share || 'all'); }; const priv = id => shareOf(id) !== 'all';
  const notes = S.notes.filter(n => n.ts > since && !priv(n.lens)).map(n => ({ id: n.id, ts: n.ts, kind: n.kind, text: n.text, answer: n.answer, pos: Math.round(n.pos || 0), lens: n.lens, ep: n.ep }));
  const listened = Object.values(S.history).filter(h => h.ep && (h.last || 0) > since && !priv(h.lens)).map(h => ({ title: h.ep.title, show: h.ep.show, url: h.ep.url, pos: Math.round(h.pos || 0), dur: Math.round(h.dur || h.ep.duration || 0), done: !!h.done, lens: h.lens, last: h.last }));
  if (!notes.length && !listened.length && !lenses.some(l => l.topics)) return toast('Nothing new since your last send.');
  const lenses = S.lenses.filter(l => shareOf(l.id) !== 'none').map(l => ({ id: l.id, name: l.name, share: shareOf(l.id), topics: l.topics || '' }));
  const code = await ListenSync.encode({ v: 'hark1', since, sent: Date.now(), lenses, notes, listened });
  const text = `Listen update for Hark (${notes.length} notes, ${listened.length} episodes). Paste this into the Listen project:\nLISTEN-HARK:${code}`;
  let ok = false;
  if (navigator.share) { try { await navigator.share({ title: 'Listen → Hark', text }); ok = true; } catch {} }
  if (!ok) { try { await navigator.clipboard.writeText(text); ok = true; toast('Copied. Paste it into your Listen project in Hark.'); } catch { prompt('Copy this and paste it into Hark:', text); ok = true; } }
  if (ok) { S.lastHarkSend = Date.now(); save(); }
};
$('#askHarkBtn').onclick = () => { const t = $('#searchInput').value.trim(); const r = prompt('What should Hark find, recommend or make?', t ? 'Recommend podcasts about ' + t : ''); if (r) { addNote(r, 'request'); toast('Saved for Hark. Tap Send to Hark in Notes.'); } };

// ---------- lens switcher ----------
function moveLens(item, after) {
  if (!item) return;
  const opts = S.lenses.map((l, i) => `${i + 1}. ${l.name}`).join('\n');
  const pick = prompt(`Move to which lens?\n${opts}`, ''); const l = S.lenses[(+pick || 0) - 1];
  if (!l) return; item.lens = l.id; if (item.ep) item.ep.lens = l.id;
  if (S.current && item.ep && S.current.id === item.ep.id) S.current.lens = l.id;
  S.queue.forEach(q => { if (item.ep && q.id === item.ep.id) q.lens = l.id; });
  save(); after && after(); toast('Moved to ' + l.name);
}
function renderLens() {
  const box = $('#lensBar');
  const items = [...S.lenses.map(l => ({ id: l.id, name: l.name + (l.private ? ' 🔒' : '') })), { id: 'mix', name: 'Mix' }];
  box.innerHTML = items.map(l => `<button class="pill lens" role="radio" aria-checked="${S.lens === l.id}" data-lens="${l.id}">${esc(l.name)}</button>`).join('');
  box.innerHTML += '<button class="pill lens" id="newLens" aria-label="New lens">＋ New</button>';
  $('#newLens').onclick = newLens;
  box.querySelectorAll('[data-lens]').forEach(b => b.onclick = () => setLens(b.dataset.lens));
  document.body.classList.toggle('private', isPrivate(S.lens));
}
function setLens(id) {
  S.lens = id; save(); renderLens(); renderNow(); renderBack();
  const t = $$('.tab.active')[0]; if (t) showTab(t.id.replace('tab-', ''));
  if (window._disc) loadDiscover();
  renderMix();
  toast(id === 'mix' ? 'Mix: everything except private lenses' : lensName(id) + (isPrivate(id) ? ': kept out of Mix and shares' : ' lens'));
}
$('#lensShare').onclick = () => {
  const opts = S.lenses.filter(l => !l.private);
  const pick = prompt('Set Hark sharing for which lens?\n' + opts.map((l, i) => `${i + 1}. ${l.name} (now: ${({ all: 'everything', topics: 'topics only', none: 'nothing' })[l.share || 'all']})`).join('\n'));
  const l = opts[(+pick || 0) - 1]; if (!l) return;
  const c = prompt(`What should "${l.name}" share with Hark?\n1. Everything (notes, questions, what you played)\n2. Topics only (just the topics you type, so Hark can build a mix)\n3. Nothing (stays on this device)`, '1');
  l.share = ({ 1: 'all', 2: 'topics', 3: 'none' })[(c || '').trim()] || l.share || 'all';
  if (l.share === 'topics') { const t = prompt(`Topics for the "${l.name}" mix (comma separated)`, l.topics || ''); if (t !== null) l.topics = t.trim(); }
  save(); renderLens(); toast(`${l.name}: shares ${({ all: 'everything', topics: 'topics only', none: 'nothing' })[l.share]} with Hark`);
};
$('#lensNames').onclick = () => {
  S.lenses.forEach(l => { const n = prompt(`Name for the "${l.name}" lens`, l.name); if (n && n.trim()) l.name = n.trim().slice(0, 16); });
  save(); renderLens();
};
function newLens() {
  const name = (prompt('Name the new lens (for example: Health, Japanese, Gardening)') || '').trim().slice(0, 16); if (!name) return;
  const priv = confirm(`Make "${name}" private?\n\nPrivate lenses stay out of Mix and shared notes, hide titles on the lock screen, and close when you leave the app.`);
  const id = 'l' + Date.now().toString(36);
  S.lenses.push({ id, name, private: priv }); save(); setLens(id);
}
$('#lensRemove').onclick = () => {
  const extra = S.lenses.filter(l => l.id !== 'work');
  const pick = prompt('Remove which lens? Its history and notes move to Work.\n' + extra.map((l, i) => `${i + 1}. ${l.name}`).join('\n')); const l = extra[(+pick || 0) - 1]; if (!l) return;
  if (!confirm(`Remove "${l.name}"?`)) return;
  const fix = x => { if (x && x.lens === l.id) x.lens = 'work'; };
  Object.values(S.history).forEach(h => { fix(h); fix(h.ep); }); S.notes.forEach(fix); S.subs.forEach(fix); S.files.forEach(fix); S.queue.forEach(fix); fix(S.current);
  S.lenses = S.lenses.filter(x => x !== l); if (S.lens === l.id) S.lens = 'work'; save(); setLens(S.lens);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && isPrivate(S.lens)) { S.lens = 'work'; save(); renderLens(); renderNow(); } });
renderLens();

// ---------- boot ----------
renderNow(); renderBack(); loadPlaylists(); loadDiscover(); loadMix();
if (S.current) { srcFor(S.current).then(u => { audio.src = u; audio.addEventListener('loadedmetadata', () => { audio.currentTime = posOf(S.current); renderTime(); }, { once: true }); setMedia(S.current); audio.playbackRate = S.settings.speed || 1; }).catch(() => {}); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
