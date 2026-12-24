# Recommendation backend

## Architecture

Vercel exposes `api/hello.ts` as a health check and `api/recommend.ts` as the authenticated recommendation endpoint. The route validates input, loads validated app data, asks OpenRouter for one structured decision, and builds the Reddit reply from the selected app's catalog data. Reddit text is limited and sent as untrusted prompt content. Canonical files are `../knowledge/apps.json` and `../knowledge/test-posts.json`; sample data is only used when `USE_SAMPLE_DATA=true`.

## Installation and configuration

From this directory, run `npm ci`. Copy the root `.env.example` to `.env` for local use and set `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (default choice: `nvidia/nemotron-3.5-super-vl:free`), and `BACKEND_SHARED_SECRET`. Use a long random shared secret and keep `.env` private. Set `USE_SAMPLE_DATA=true` only for local sample runs. Without it, `data/apps.json` must exist; production does not fall back to samples.

## API

`POST /api/recommend` requires `Content-Type: application/json` and `x-api-key` equal to `BACKEND_SHARED_SECRET`.

```json
{"postId":"example","title":"Example title","body":"Example post"}
```

`postId` is 1–40 characters, `title` is at most 300 characters, and `body` is at most 2000 characters (empty is allowed). Empty title and body produce a no-match without an LLM call.

Matching response: `{"match":true,"appId":"mungo","reply":"..."}`. No match: `{"match":false,"appId":null,"reply":null}`. Errors use 400 for invalid input, 401 for missing/invalid credentials, 405 for other methods, 429 for upstream rate limits and 502 for upstream/configuration failures.

## Development

- `npm run build` compiles strict TypeScript.
- `npm test` runs mocked unit tests; tests do not call OpenRouter.
- `npm run sync-knowledge` validates and copies the actual `../knowledge/apps.json` into `data/apps.json` without changing the source.
- Set `BACKEND_URL` and `BACKEND_SHARED_SECRET`, then run `npm run eval` to use the actual 20 posts in `../knowledge/test-posts.json`. Requests are at least four seconds apart and the JSON report is written to `reports/evaluation-report.json`. Stop when rate-limited; do not run more than twice per day. The dataset does not label an expected app ID, so wrong-app accuracy cannot be measured.
- `npm start` starts Vercel's local development server.

## Vercel setup

In the Vercel project settings, add `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, and `BACKEND_SHARED_SECRET` to the desired environments. Keep secrets in Vercel's environment settings, not in Git. Make sure the validated real `data/apps.json` is part of the deployment before enabling recommendations. After deployment, check `/api/hello`, then call `/api/recommend` with a test post and the matching `x-api-key`. No production settings have been changed and no deployment has been made as part of this work.

## Known limitations

The teammate catalog has no app summaries, feature lists or exclusions. The model therefore has limited grounding, and replies omit feature bullets. Test posts provide binary categories but no expected app IDs, so wrong-app evaluation is unavailable. The model's choice is probabilistic despite temperature zero. The endpoint has no persistent request rate limiter; upstream 429 errors are returned safely.

## Phase 2 completion report

| Task | Status | Notes |
|---|---|---|
| A | Complete | Strict TypeScript, scripts, sample fixtures, existing health route preserved, `.env` ignored. |
| B | Complete | Zod validates the teammate's `{apps:[...]}` shape and syncs it without changing the source. App descriptions and features are not present in the source. |
| C | Complete | One app maximum, no-match path, untrusted input, `not_for`, JSON prompt, 2000-character body limit. |
| D | Complete | Environment-based OpenRouter, zero temperature, 300-token cap, 20-second timeout, safe error mapping. |
| E | Complete | Extracts first JSON object, validates, retries once, rejects unknown app IDs, cleans explanation. |
| F | Complete | Required format, up to four catalog features, catalog link only. |
| G | Complete | POST route, constant-time secret comparison, validation, status handling, privacy-safe decision logs. |
| H | Complete | 16 Vitest unit tests passed; upstream requests are mocked. |
| I | Prepared | Setup and endpoint instructions included; production variables and deployment remain manual. |
| J | Partially complete | Evaluator uses the teammate's 20 categorized posts and throttles requests. Remote evaluation is blocked until URL and shared secret are configured; expected app IDs are absent. |
| K | Complete | This architecture, setup, API, operation and limitation guide. |

Build: passed (`npm.cmd run build`). Tests: 16 passed (`npm.cmd test`), with mocked upstream fetch. Both teammate JSON files validated (2 apps, 20 posts). Runtime catalog was synchronized by copying the validated source; the `tsx` launcher could not run here because Node's `os.userInfo()` fails with `uv_os_get_passwd returned ENOMEM`. The actual remote evaluation is blocked; see `reports/evaluation-report.md`. No production request or deployment was made.
