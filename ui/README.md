# ui

The Next.js front end for the Table 5 Clinic Plan.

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

## Bear animations

The nurse bear mascot has three animations: `idle`, `map` and `clipboard`. Each animation is one WebP sprite sheet in `public/bear/`. CSS steps through the frames, so the animations use no JavaScript timers.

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

## Deploy to Cloud Run

Run this from the `ui` folder. Cloud Run builds the app from source with Google Cloud buildpacks.

```bash
gcloud run deploy ui --source . --region us-east1 --allow-unauthenticated
```

The command prints the service URL when the deploy is done.

To point the deployed chat at a deployed agent, add `--set-env-vars AGENT_URL=<agent URL>`. `make deploy` in `backend/` deploys the agent as a private service. The route does not send an identity token yet, so it cannot call the private agent until it does.
