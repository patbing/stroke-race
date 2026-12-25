# Stroke Race

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

**Play:** https://patbing.github.io/stroke-race/

![Two models drew a lobster; only one was recognised](screenshot.png)

Two models get the same secret word and draw it on a white canvas as a list of pen strokes. A third model, which never sees the word, looks at each canvas at set checkpoints and tries to name the drawing. The first painter whose picture is guessed right wins; if nobody guesses it, that is a normal result too.

## Rules

- Pick two painters from four models (the first two are the default), a subject from the 60 hand-written ones in `js/subjects.js`, or type your own subject. The list is made of deliberately confusable single-word objects and animals such as `anchor`, `saxophone`, `ladder`, `wheelbarrow`, `lobster`, `ostrich` and `stethoscope`; each lists a few common other names that also count. Typed subjects count only as themselves. Check **Hide the subject** to keep the word secret while you guess along with the models.
- Each painter is asked for 15 to 40 strokes in JSON: `{"strokes":[{"color":"#rrggbb","width":1..12,"points":[[x,y],...],"why":"6 words or less"}]}`. Points use coordinates from 0 to 100, with 2 to 24 points per stroke. Painters are told to draw big shapes first and never write letters or numbers.
- `js/engine.js` cleans every stroke: it clips coordinates and width to range, drops strokes with a bad color, bad width, or fewer than two usable points, keeps at most 24 points and 40 strokes, and cuts `why` to six words. If fewer than 10 strokes remain, the painter is asked one more time.
- Both canvases play in the same beat, one stroke at a time, tracing the points as if by hand. You can pause, change speed (1x, 2x, 4x), start over, or scrub with the stroke slider. Dragging to the last stroke of an undecided race turns the button into **Ask the guesser**, which sends the finished drawings once before the result. The `why` note for the current stroke sits under each canvas.
- Playback stops at strokes 3, 6, 10, 15, 21, 28 and the last stroke. Each canvas is sent as a PNG to the guesser, which answers `{"guess":"...","sure":0..100}`. Guesser requests ask for `reasoning_effort: "low"` so they answer quickly. A side that has already guessed right is not asked again.
- **Prefetch:** while a segment plays, the next checkpoint's canvas is drawn off-screen (with the same drawing function as the visible boards) and its guess requests are sent ahead of time, one checkpoint at a time and at most one request per side. Answers are kept out of sight until that checkpoint is reached: if the reply is ready it is shown at once, otherwise the round waits as usual. If a prefetch fails, the error and **Try again** controls appear at that checkpoint. Pending prefetch requests are aborted when the round is decided or you leave; skipping past a prefetched checkpoint with the slider discards it.
- A guess is correct when it matches the subject or an allowed word after ignoring case, articles (a, an, the), punctuation, spacing, regular plurals, and in/inside or on/on top of wording. A wrong or malformed reply is asked once more; if it is still unusable, the page shows a readable error and a **Try again** button.
- The winner is the side guessed correct at the earlier checkpoint. If both are correct at the same checkpoint, the higher `sure` wins and the result text calls it a **Photo finish**; if that is also equal, it is a dead heat. If neither is ever correct, the result is **Nobody could tell**.
- With the subject hidden, you can type guesses while the strokes appear. The end screen compares the stroke where you got it with the stroke where each model got it.
- The result screen shows both drawings, model names, guessed-at strokes, the full guess record, and a button that saves everything as one PNG card.

## How it uses Pollinations

All requests go through `js/api.js` using the key from `<polli-connect>`; the page never asks for a key. No key is stored by the app.

- Painters: `openai/gpt-6-luna` and `mistralai/mistral-large-4` by default; `tencent/hy4-flash` and `z-ai/glm-5.3-flash` can be picked instead. One `chatJson` request per painter, plus one more only when its reply is malformed or leaves fewer than 10 usable strokes. If only one painter fails, the finished drawing is kept and **Try again** asks only the other painter.
- Guesser: `openai/gpt-6-luna`, asked with `reasoning_effort: "low"`. Up to one request per canvas at each of the seven checkpoints (14 at most for a round), fewer once a side has guessed right. Prefetch only moves a request earlier, so a normal round asks no more than that (apart from a malformed-reply retry). Skipping past a checkpoint with the slider or leaving mid-round can waste a prefetched request that is then aborted, so those cases can add requests. Each request sends the canvas as a PNG data URL. A malformed guess reply is retried once.
- `js/demo.js` holds one hand-written example round (`Hand-drawn example A` gets the cat at stroke 10, `Hand-drawn example B` at stroke 15). It uses no network requests and is labelled on screen as hand-written, not live model output.

## Run locally

No build step and no install needed. Serve this folder as static files, for example:

```sh
npx serve .
```

Then open the local address it prints. Sign in with the connect button at the top right to play live, or choose **See an example** to watch the hand-written round without signing in.

## Tests

Pure rules live in `js/engine.js` and have no DOM or network code. `tests/engine.test.js` also runs the page logic against a fake DOM and fake `fetch` to check fast, slow (5 s), failed, cancelled and already-decided prefetch cases. Run the tests with:

```sh
node --test
```

Syntax-check each script with:

```sh
node --check js/api.js
node --check js/app.js
node --check js/engine.js
node --check js/subjects.js
node --check js/demo.js
node --check tests/engine.test.js
```

## Made with

Built with AI coding agents: DeepSeek V4.1 Flash wrote most of the code, Claude set the rules, ran live rounds and fixed what they showed.
