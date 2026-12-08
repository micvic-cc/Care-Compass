# ui

The Next.js front end for Care Compass, the Table 5 app.

## Run locally

```bash
cd ui
npm install
npm run dev
```

Open http://localhost:3000.

## Connect the chat to an agent

The chat page sends each message to `/api/chat`. That route forwards it to an ADK (Agent Development Kit) API server. Without `AGENT_URL`, the route returns mock planner, auditor and explainer replies.

| Variable | Default | Meaning |
|---|---|---|
| `AGENT_URL` | not set (mock mode) | Base URL of the ADK API server, for example `http://localhost:8000` |
| `AGENT_APP_NAME` | `agents` | The ADK app name: the folder `backend/agents` |
| `AGENT_USER_ID` | `ui` | The user ID for ADK sessions |

To test against a local agent, start the API from `backend/`, then start the UI from `ui/`:

```bash
cd backend && make api                      # http://localhost:8000
cd ui && AGENT_URL=http://localhost:8000 npm run dev
```

One full planner, auditor and explainer reply takes about 90 to 105 seconds, so it can pass the route's 90 second limit.

Each reply shows the name of the agent that wrote it and the tools it called.

The route answers with `{ ok: true, sessionId, turns, source }` or with `{ ok: false, error: { code, message, retryable } }`. The route stops the agent call after 90 seconds. When the agent server does not know the session, the route starts one new session and tries again.

### Chat components

A tool response can show a card in the chat. The route reads `functionResponse` parts from the ADK events and checks the shape of each payload before the UI uses it.

| Tool name | Card |
|---|---|
| `show_map` | Map with numbered stops |
| `propose_ranking` | Ranking that the user can reorder |
| `set_schedule` | Schedule with one tile for each day |

The types are in `src/lib/chat-types.ts`. A payload with the wrong shape shows a fallback card and not the data.

### Mock test hooks

In mock mode, put a hook in a message to test a state without a broken agent:

| Hook | Result |
|---|---|
| `#fail:<code>` | The route returns this error code. Codes: `bad_request`, `agent_unreachable`, `agent_error`, `timeout`, `session_lost`, `empty_reply`. |
| `#slow` | The route waits 25 seconds before it answers. |
| `#badcard` | The planner sends a map with bad data. |
| `#unsaved` | With an order such as `2 1 3 4 #unsaved`, the schedule is not saved. |

A message that holds only stop numbers, or that starts with `Use this order:`, returns a schedule. The message `Save the schedule again.` returns a saved schedule in the first order. Open http://localhost:3000/states to see all cards and error states at once. The full list of error states is in `docs/error-states.md`.

## Voice input

The user can speak a message in place of typing it. The app uses the Web Speech API of the browser, so it needs no server and no npm package. Chrome and Safari have the API. Firefox does not have it, so Firefox shows no mic button.

1. The user clicks the mic button, left of Send. The browser asks for the mic.
2. While the user talks, a waveform takes the place of the text input. The bars fill in from the right edge and move slowly to the left. They rise with the loudness of the voice and fall to a low line in silence. The mic button becomes a yellow Stop button, and Send is off.
3. On Stop, or when the browser ends the recognition, the app releases the mic. It adds the words to the end of the draft, with one space between, and puts the focus at the end of the input. The app does not send the message. The user edits it and presses Send.

Voice input also stops when the tab is hidden, when the device goes offline, when a reply is pending, and when the user leaves the chat view. The mic button is off while a reply is pending or the device is offline. The app shows no interim words, because they do not fit in the bar.

Errors show under the composer, in the same place as the other composer errors:

| When | Message |
|---|---|
| The user or the browser blocks the mic | "Allow the mic to talk to Cubby." |
| The browser heard no speech | "Cubby did not hear anything. Try again." |
| Any other error | "Voice input stopped. Try again or type." |

The code is in `use-voice-input.ts` (speech to text), `use-audio-level.ts` (loudness) and `waveform.tsx` (bars) in `src/components/chat-shell/`. Open http://localhost:3000/states to see the waveform with a fake level and no mic.

## Bear animations

Cubby, the nurse bear mascot, has three animations: `idle`, `map` and `clipboard`. Each animation is one WebP sprite sheet in `public/bear/`. Each frame is a layer cut from the sheet, and a small timer moves to the next frame. The next frame fades in while the last one fades out (`--motion-crossfade`, 400 ms), so the bear moves without hard cuts. A change of mood (portrait, map, clipboard) fades the same way. Under reduced motion the bear shows the first frame only.

The source frames are in `assets/bear-src/`. Name each frame `<animation>-<n>.webp`, for example `map-4.webp`. The script finds the frames by this pattern and sorts them by number. The time for each frame and the loop setting are in `animationTimings` in `scripts/build-bear-assets.mjs`. To rebuild the files in `public/bear/` after you add or change a source frame, run:

```bash
npm run build:bear
```

The script aligns the frames of each animation, writes the sprite sheets, the portrait avatars and the helpers image, and prints the file sizes. It also writes `src/components/bear/bear-manifest.json` with the frame count, the time for each frame and the loop setting of each animation. The `Bear` component reads the manifest, so a new frame needs no code change. Commit the generated files, so a deploy does not need to run the script.

To show the bear, use the `Bear` and `BearAvatar` components:

```tsx
import { Bear, BearAvatar } from "@/components/bear/bear";

<Bear animation="map" size={96} />
<Bear animation="clipboard" onFinish={() => setDone(true)} />
<BearAvatar size={36} />
```

The `idle` and `map` animations loop. The `clipboard` animation plays once, holds the last frame and then calls `onFinish`. The bear pauses when it is off screen. When the user asks for reduced motion, the bear shows the first frame only. Open http://localhost:3000/bear to see all animations.

## Motion

All motion uses CSS transitions or keyframes on `transform` and `opacity`, with small React hooks. The app uses no animation library. The durations and easings are tokens in `src/app/globals.css`:

| Token | Value | Use |
|---|---|---|
| `--motion-press` | 100 ms | Button press |
| `--motion-fast` | 150 ms | Composer ring, button colors, chip shadows |
| `--motion-view` | 160 ms | Tab change |
| `--motion-base` | 200 ms | Messages, words, notices, ranking rows |
| `--motion-panel` | 240 ms | Side panel and the growth of the top bear |
| `--motion-card` | 260 ms | Cards in a turn |
| `--motion-crossfade` | 400 ms | Steps of the loading line |
| `--ease-out`, `--ease-in-out` | cubic-bezier curves | All motion |

| Element | Motion |
|---|---|
| New user message | Fades in and rises 8 px. |
| New agent turn | The soft block and its label fade in. Then the words appear one by one, 18 ms apart. The full text takes at most 900 ms. |
| Cards in a turn | Fade in, rise 12 px and scale from 0.98 to 1 after the text ends. |
| Turns of one reply | Each turn starts when the turn before it ends. |
| Loading line | "The cubs are working" with three pulsing dots. Under it, a step line crossfades to the next helper every 2.4 s. After 20 s, the slow text replaces the steps. |
| Top bear | While a reply is pending, the bear at the top center grows from 64 px to 88 px (56 px to 72 px on phones) and plays the map animation. When the reply arrives, it plays the clipboard animation once, then shrinks back to the still portrait. After a failed reply, it shrinks back at once. |
| Side panel | Slides 24 px and fades. Its column width changes with it, so the chat does not jump. |
| Thread edges | Messages fade out at the top under the bear and at the bottom above the composer (`--fade-size` 96 px, `--fade-bottom` 56 px). |
| Tab change | The new view fades in. The circle behind the selected tab glides to the new tab in the rail and the phone tab bar. |
| Ranking reorder | Rows move to their new place with a FLIP (first, last, invert, play) animation. |
| Error and status notices | Fade in. |
| Buttons | Scale to 0.96 on press. Hover changes the background only on devices with a pointer. |
| Composer | A 1 px ink ring shows on focus. |
| Suggested prompts | The shadow of a chip rises on hover. |

Only turns that arrive live animate. The thread clears the motion plan of a turn when its motion ends, so the turn does not animate again after a tab change. Screen readers get the full text of a turn at once.

When the user asks for reduced motion, a rule in `globals.css` sets every duration and delay to almost zero. Everything then appears at once with no movement. The top bear keeps its rest size and shows the first frame of each animation.

The bear shows only at the top center of the chat. Agent turns, the loading line and error notices have no avatar. On wide screens, the top bear is the button that opens and closes the side panel. The panel is closed on the first visit, and the app keeps the last choice in localStorage.

## Surfaces

The app uses soft depth in place of borders. The surface tokens are in `src/app/globals.css`. Use only these radius values, and `50%` for circles:

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 12 px | Ranking rows, tiles, small chips, notices, tool lines |
| `--radius-md` | 20 px | Cards, agent turn blocks, user messages, the composer, the side panel, the map card |
| `--radius-pill` | 999 px | Buttons, pills, suggestion chips, the avatar name pill, the phone tab bar |
| `--shadow-rest` | soft 2 px shadow | Cards and suggestion chips at rest |
| `--shadow-raised` | soft 16 px shadow | The composer, the side panel, the top bear, a chip on hover, a dragged ranking row |
| `--surface` | `#F6F6F4` | Agent turn blocks, notices, suggestion chips, the nav rail, the phone tab bar |

`--surface` and the shadows are tints of `--ink` and `--paper`, so the app keeps three hues: `--ink`, `--paper` and `--accent`. Primary buttons stay yellow (`--accent`).

The empty chat shows three suggested prompts, one on each row. The text is in `src/components/chat-shell/suggested-prompts.ts`. A click on a prompt sends it on the same path as a typed message.

## Deploy to Cloud Run

Run this from the `ui` folder. Cloud Run builds the app from source with Google Cloud buildpacks.

```bash
gcloud run deploy ui --source . --region us-east1 --allow-unauthenticated
```

The command prints the service URL when the deploy is done.

To point the deployed chat at a deployed agent, add `--set-env-vars AGENT_URL=<agent URL>`. `make deploy` in `backend/` deploys the agent as a private service. The route does not send an identity token yet, so it cannot call the private agent until it does.
