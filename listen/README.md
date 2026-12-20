# Listen

A personal podcast player that runs as a web app (add it to the iPhone Home Screen, or open it on a Mac): lock-screen controls, ±30 s skip, queue, history with resume points, episode search, follows, notes, voice commands, and recommendation lenses.

Live: https://eeva6.github.io/night-shift-build-lab/listen/

## Run locally
```
cd listen && python3 -m http.server 8000   # open http://localhost:8000
```

## Tests
```
node --test listen/test/sync.test.js        # Node 18+
```

## Changelog
- **2026-12-20 v12: device sync.** Settings → "Send to my other device" makes a private sync link (AirDrop / Messages / copy); opening it on the other device merges episode positions and history (newer wins per episode), notes, follows and lenses, and takes the queue and now-playing from whichever device changed them last. Sync data rides in the link's `#` fragment, so it never reaches a server. API key and Private-lens items are left out. Fixes a Restore bug where older data from the other device overwrote newer positions on this one. Result: 11/11 Node tests pass; a 200-episode history compresses from 35,541 to 4,780 characters. On iPhone, the Home Screen app keeps its own storage apart from Safari, so there use "Paste sync link" inside the app. Not yet tried in Safari on a phone or Mac.
- 2026-12-19 v1-v11: player, queue, history, search, For You and Discover, Talk voice mode with push-to-talk, lenses.
