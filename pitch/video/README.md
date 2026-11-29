# BreachZero pitch film

This is a 3:00 motion video of the BreachZero pitch, in English, 1920 × 1080 at 30 fps. It is built with [Remotion](https://www.remotion.dev/), with the same pipeline as the SkyGuard promo videos: three ElevenLabs v4 voices, Lyria music at the song's beat, ElevenLabs sound effects, and one mixer.

**Output:** `out/breachzero-pitch.mp4`, with English captions in `out/breachzero-pitch.en.srt`.

## Style

The film takes the SkyGuard editorial look and dresses it in the BreachZero app's own palette.

**Paper scenes**
- The background is the app's grey paper (`#eceef0`), with white tiles and hairline borders and no shadows.
- Text is ink (`#0b0b0c`). There is one loud lime (`#c4f829`), used as a marker behind the key word in each line.
- Red appears only for an attack.

**Dark beats**
- The two dark beats are "you can't patch it" with the AI attackers, and "the real war begins".
- They use the black of the app's splash, with its dot grid.

**The drop**
- On "BreachZero" the whole frame floods lime, with the black mark and wordmark.

**Type**
- Headlines are tight, heavy Bricolage Grotesque.
- Labels are mono, with a small lime square in front ("■ 02 · ATTACK").
- Every word rises on the frame it is spoken.

**Opening**
- The film starts with the app's start-up splash, rebuilt frame for frame from the app's own SVG and CSS keyframes.
- The B rises and a laser cuts the Z. Then the laser sweeps the screen along the Z's diagonal and the halves slide apart.

**Transitions**
- The same diagonal laser cut is the transition between the major acts.
- The lime sheet lifts off the drop. The business scenes are joined by whip pans.

**Demo**
- The demo is the real app, recorded headless with a visible cursor (`rec/record.mjs`): New audit, the audit's Replay (tools attacking, findings confirmed, fixed, re-verified), the diff, the 8/8 verdict, and the monitoring Replay.
- It plays in a hairline window, with a camera that moves to whatever is being said.

## Pipeline

```bash
npm install
```

```bash
node scripts/tts.mjs
```
Generates the voice lines (`src/script.json`) through OpenRouter.

```bash
node scripts/music.mjs
```
Generates the three Lyria pieces (`src/music.json`) through OpenRouter.

```bash
node scripts/layout.mjs
```
Lays everything out in time and writes `src/timeline.json` and `src/voice.json`.

```bash
node scripts/mix.mjs
```
Mixes voice, music and effects into `public/mix.wav` and writes the captions.

```bash
npx remotion render src/pitch/index.ts BreachZeroPitch out/breachzero-pitch.mp4
```
Renders the film. `npm run render` runs the layout, the mix and the render in one go. `npm run studio` opens a live preview.

**Keys**
- `OPENROUTER_API_KEY` is read from `.env`, which git ignores.
- The voices and music are generated once and committed, so mixing and rendering spend no credits.

**Voices**
- The model is ElevenLabs `eleven_v4`, through OpenRouter's ElevenLabs endpoint. The same library voices are used as in the SkyGuard pitch-en:
  - **Adrian** leads.
  - **Daria** explains.
  - **Derek** gives the short asides ("Okay. So you patch it…", "And the audit?", "We close the loop.").
- The endpoint returns audio only. `tts.mjs` rebuilds the word timing from the pauses ffmpeg finds, matched to the punctuation.
- The clips play at ×1.1 (`voiceTempo`) so the film fits in 3:00.
- Names were checked by transcribing the clips with Gemini through OpenRouter. "Vujica" is spelled "Vooyeetsa" for the voice.
- Two lines are generated but left out of the film (`report` and `team`), because the picture already shows them.

**Music**
- Three Lyria 3 pieces:
  - `a_open` plays under the splash and the opening.
  - `b_tension` plays under the dark beat. It cuts dead, leaving a second of silence before the drop.
  - `c_main` starts on its own opening hit, on the word "BreachZero".
- `scripts/beats.mjs` measured `c_main` at 123.05 BPM, with its opening hit at 1.997 s and its final chord on bar 84.
- `layout.mjs` makes two cuts on beat lines, both keeping the bar phase:
  - Under "the real war begins" the music jumps into the song's dark middle section.
  - From the market on, it runs so that its final chord lands on the closing "BreachZero."
- Every section starts on a beat.

**Sound effects**
- These are ElevenLabs sound effects, shared with the SkyGuard videos: whoosh, impact, sub drop, riser, reverse, shimmer, scan, notify, click, pop, tick and tapestop.
- `layout.mjs` places them on words and cuts. Examples: the laser and split in the splash, the drop, a pop for each finding, ticks on the monitor's detectors, a hit on "brake".

**Recording the app again**
- Run `.venv/bin/breachzero serve --port 8787` from `spi_hackathon/`.
- Then run `node rec/record.mjs [splash|overview|newaudit|run|monitor]`. It writes `public/app/*.mp4` and `src/app-marks.json`.

## Files

| Path | What |
|---|---|
| `src/script.json` | The 31 voice lines, voices, sections, display spellings |
| `src/music.json` | Lyria prompts |
| `src/timeline.json`, `src/voice.json` | Generated by `layout.mjs`: sections, voice offsets, music cuts, effects, word timing |
| `src/pitch/` | The film: `Pitch.tsx` (scenes and transitions), `Splash.tsx` (the app's splash and the laser cut), `kit.tsx` (editorial kit), `time.ts`, `scenes/` |
| `public/voice`, `public/music`, `public/sfx`, `public/app` | Voice clips, music, effects, app recordings |
| `src/short/`, `public/short/` | A separate vertical short made in another session. It has its own entry, `src/short/index.ts` |

## Honesty notes

- The demo contract (CommunityVault) is deliberately vulnerable. The audit shown is the app's Replay of a scripted-playbook run: the agent steps were written in advance, but every build, tool run and test check in it is real.
- The "$48,200,000 value locked" figure is labelled as an illustration.
- The pause is shown as authorization-gated, as it is in the product. Blocking individual addresses is not claimed.
- Market figures carry their source on screen.
