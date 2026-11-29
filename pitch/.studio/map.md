# pitch — BreachZero pitch material

Untracked pitch material for BreachZero (AI that attacks a smart contract before deploy, proves findings, fixes code and monitors after deploy). Language: Croatian (deck, speech); the film is in English.

## Deck (`deck/`)

- `deck/index.html` — single-file HTML deck, 17 slides (`<section class="slide">` inside `<main id="deck">`), fixed 1920×1080 canvas scaled to the window. Inline CSS and JS, no build step.
- `deck/_variants/demo-proof.css`, `demo-proof.js` — dev-only alternative layouts for slide 10 (demo-proof): `ledger`, `verdict` (dark), `cards`. A guarded script at the end of `index.html` loads them only on localhost/127.0.0.1 with `?variant=<id>`; the JS swaps the slide's markup before the deck script runs. Marked for removal once one is chosen.
- `deck/fonts/` — local fonts. `deck/media/` — app recordings `run.mp4`/`run.jpg` (demo slide 9) and `monitor.mp4`/`monitor.jpg` (slide 12).

- `deck/pitch-2min.html` — the 2-minute deck, same folder so it shares `fonts/`; served at `/pitch-2min.html` (also opens straight from disk). Slides: title · dates, then ≈ 13.600 ETH, then ≈ 27 mil. € (DefiLlama data embedded in the file: 37 code exploits with a known cause, each priced in ETH on its own day) · AI attackers (the sentence alone, then the numbers) · flash loan in one transaction (the clock) · BreachZero · the app's run view ported from `web/src/run/Stage.tsx` (attack to 4 findings, then the fix loop to 0) · the turn (tested, fixed, deployed, each crossed off, then "Sad kreće belaj." alone, centred on the whole screen) · the web has Cloudflare · your contract stands alone, then the Guard (canvas particles) · a ruler of days (half-day, day, month and date ticks on the canvas) that time runs along fast; before each of five dates (protocols whose bugs DefiLlama files under one category, share accounting) the attack drops in as the same small red zigzag, and when it lands a pin goes up with the date, name and amount lost (the label keeps the zigzag) while a loss counter adds them up to 1,41 mil. $; time stops at 27 Nov with "Tko je sljedeći?", and on the click a lime outline of the zigzag (the rule from the audit) waits on the sixth date, the same attack falls into it, turns lime, and the sixth pin reads "ZAUSTAVLJENO · Vaš ugovor · 0 $" · community audit (optional, off unless `O` or `?community=1`) · team (`deck/team/blaz.jpg`, `oliver.jpg` are picked up when present) · close · seven Q&A slides. No caption lines on slides by request: big type and one visual only. Each slide's `data-t` is its budget and its `<aside class="note">` the spoken line. Croatian in the markup, English in `data-en`. Keys on top of the ones below: `L` language, `N` speaker notes, `T` rehearsal timer, `O` community slide on/off, `Q` or `1`–`7` jump to a Q&A slide. `?lang=en`, `?notes=1`, `?timer=1` work too.

Sections of `index.html` (slide numbers): Uvod 1 · Problem 2–7 (.NET/PyPI supply-chain news, recovery clock vs. Solidity, Truebit 2026, AI attackers + audits) · Rješenje 8 · Demo 9–11 (attack, proof, fix) · Nakon deploya 12 (monitor) · Tržište 13 · Poslovni model 14 · Konkurencija 15 · Tim 16 · Kraj 17.

Navigation: → ↓ PageDown Space Enter / left click / wheel = next step or slide; ← ↑ PageUp Backspace / right click = back; Home/End; `F` = fullscreen. Some slides have build steps (`data-steps`). The URL hash holds the 1-based slide number (`#5`), updated via `history.replaceState` and read on load.

### Serve

Plain static HTML; serve the folder (videos load from `media/`):

```sh
cd pitch && python3 -m http.server 8080 -d deck
# open http://localhost:8080/#1
```

The port is not defined anywhere in the repo; 8080 is the convention used in `.studio/screens.json`.

## Speech and research

- `PITCH_HR.md` — 3-minute Croatian speech (~430 words) with slide cues and timings.
- `research/01_problem_prijetnje.md`, `02_ai_modeli.md`, `03_trziste_poslovni_model.md`, `04_konkurencija_zastita.md` — sources for every figure.

## Pitch film (`video/`)

Remotion 4 project (React 19, TypeScript): 3:00 English film, 1920×1080 @ 30 fps. See `video/README.md`.

- `src/pitch/` — `BreachZeroPitch` composition (`index.ts`, `Root.tsx`, `Pitch.tsx`, `Splash.tsx`, `scenes/`); `src/short/` — a short cut; `src/script.json`, `src/music.json` — timeline data.
- `scripts/` — `tts.mjs`, `music.mjs`, `layout.mjs`, `mix.mjs`, `beats.mjs` (voice, music, layout, audio mix). `rec/` — `record.mjs`, `cdp.mjs` app screen recorder.
- Scripts: `npm run studio`, `npm run render` (→ `out/breachzero-pitch.mp4`), `voice`, `music`, `layout`, `mix`, `record`.
- Output: `out/breachzero-pitch.mp4`, captions `out/breachzero-pitch.en.srt`. `video/.env` exists (environment for the voice/music scripts; do not commit).
