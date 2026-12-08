# ui

The Next.js front end for the Table 5 Clinic Plan.

## Run locally

```bash
cd ui
npm install
npm run dev
```

Open http://localhost:3000.

## Deploy to Cloud Run

Run this from the `ui` folder. Cloud Run builds the app from source with Google Cloud buildpacks.

```bash
gcloud run deploy ui --source . --region us-east1 --allow-unauthenticated
```

The command prints the service URL when the deploy is done.
