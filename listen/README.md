# Listen

A personal podcast player that runs as a web app (add it to the iPhone Home Screen, or open it on a Mac): lock-screen controls, ±30 s skip, queue, history with resume points, episode search, follows, notes, voice commands, and recommendation lenses.

Live: https://eeva6.github.io/night-shift-build-lab/listen/

## Run locally
```
cd listen && python3 -m http.server 8000   # open http://localhost:8000
```

## Tests
```
node --test listen/test/sync.test.js listen/test/voice.test.js listen/test/queue.test.js listen/test/resume.test.js listen/test/search.test.js listen/test/wiring.test.js
```

## Changelog
- **2026-12-25 tests: wiring checks (no app change).** `wiring.test.js` checks, without a browser, that every local file index.html references exists, all `?v=` versions match each other and sw.js, every versioned asset is in the service-worker cache, every static `$('#id')` in app.js exists in index.html, and the pure modules parse. Result: 5 new tests, 44/44 total pass. Catches the easy-to-make mistake of bumping one version and not the other; does not run app.js in a browser.
- **2026-12-26 v20: ask-the-episode is testable.** Prompt building and answer parsing moved into `ask.js` (pure). Private-lens episodes now send no title/show/notes to the answer service (before, only the lens mask in the UI hid them). Result: 7 new Node tests pass. Not run in a browser; no real API call made.
- **2026-12-24 v19: episode search ranking is testable; resume rewinds 3 s.** Episode-search scoring moved into `search.js` (pure): title words weigh more than show, then description; whole words beat substrings; an exact phrase in the title gets a bonus; duplicates dropped; ties newest first. Resuming an episode now starts 3 s before where you stopped (`startAt`, previously tested but unwired). Result: 8 new Node tests pass; sync 11/11, voice 7/7, queue 7/7, resume 6/6 still pass. Not run in a real browser; ranking quality on live Apple results not measured.
- **2026-12-23 v18: progress/skip logic is testable.** Position recording, the finished-near-end rule, skip clamping and Media Session (lock screen) position state moved out of app.js into `resume.js` (pure functions). The position state is now skipped when duration is invalid. Result: 6 new Node tests pass; sync 11/11, voice 7/7, queue 7/7 still pass. `startAt` (3 s rewind) is tested but not wired in yet. Not exercised in a real browser or on a lock screen.
- **2026-12-22 v16: queue/back logic is testable.** Add-to-queue, play-next, advance and Back moved out of app.js into `queue.js` (pure functions, same behavior). Result: 7 new Node tests pass (dedupe, front/back, advance marks done only near end, Back needs >5 s, cap 10, resume/restart); voice 7/7 and sync 11/11 still pass. Not exercised in a real browser.
- **2026-12-21 v15: voice parsing is testable.** Wake-word and command parsing moved out of app.js into `voice.js` (pure functions; app executes the returned intent). Added soundalikes (hawke, haak). Result: 7/7 Node tests pass (`node --test listen/test/voice.test.js`) over soundalike wake words, arming, host-speech rejection, custom wake word, skip/speed/note/search/ask commands; sync tests still 11/11. Real microphone recognition is not tested here; this checks the text parsing only.
- **2026-12-20 v12: device sync.** Settings → "Send to my other device" makes a private sync link (AirDrop / Messages / copy); opening it on the other device merges episode positions and history (newer wins per episode), notes, follows and lenses, and takes the queue and now-playing from whichever device changed them last. Sync data rides in the link's `#` fragment, so it never reaches a server. API key and Private-lens items are left out. Fixes a Restore bug where older data from the other device overwrote newer positions on this one. Result: 11/11 Node tests pass; a 200-episode history compresses from 35,541 to 4,780 characters. On iPhone, the Home Screen app keeps its own storage apart from Safari, so there use "Paste sync link" inside the app. Not yet tried in Safari on a phone or Mac.
- 2026-12-19 v1-v11: player, queue, history, search, For You and Discover, Talk voice mode with push-to-talk, lenses.
