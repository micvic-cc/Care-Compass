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
| `AGENT_APP_NAME` | `clinic_plan` | The agent folder name under `backend/agents` |
| `AGENT_USER_ID` | `ui` | The user ID for ADK sessions |

To test against a local agent, start the ADK server from the repository root, then start the UI:

```bash
adk api_server backend/agents
AGENT_URL=http://localhost:8000 npm run dev
```

Each reply shows the name of the agent that wrote it and the tools it called.

## Bear animations

The nurse bear mascot has three animations: `idle`, `map` and `clipboard`. Each animation is one WebP sprite sheet in `public/bear/`. CSS steps through the frames, so the animations use no JavaScript timers.

The source frames are in `assets/bear-src/`. To rebuild the files in `public/bear/` after you change a source frame, run:

```bash
npm run build:bear
```

The script aligns the frames of each animation, writes the sprite sheets, the portrait avatars and the helpers image, and prints the file sizes. Commit the generated files, so a deploy does not need to run the script.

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

To point the deployed chat at a deployed agent, add `--set-env-vars AGENT_URL=<agent URL>`. The route does not send an identity token, so the agent service must allow unauthenticated requests.
