# Recommendation backend

## Architecture

Vercel exposes `api/hello.ts` as the existing hello endpoint, `api/health.ts` as a GET-only health check, and `api/recommend.ts` as the authenticated recommendation endpoint. The recommendation route validates the request, loads the validated catalog, asks the configured OpenRouter model for a strict structured decision, validates the result, and builds a Reddit reply using catalog data. Reddit post content is sent separately from the trusted system instruction and is treated as untrusted data.

The source catalog is `../knowledge/apps.json`; the synchronized runtime catalog is `data/apps.json`. `../knowledge/test-posts.json` contains the evaluation cases. Sample data is only used when `USE_SAMPLE_DATA=true`.

## Installation and configuration

From this directory, run `npm ci`. For local development, copy the root `.env.example` to `.env` and configure:

- `OPENROUTER_API_KEY` for OpenRouter authentication.
- `OPENROUTER_MODEL` for the current OpenRouter model.
- `BACKEND_SHARED_SECRET` for `x-api-key` request authentication.

Keep `.env` private. Production does not fall back to sample catalog data; `data/apps.json` must be included in the deployment.

## API

`GET /api/health` returns `{"ok":true}` and accepts GET only. The existing `/api/hello` endpoint is preserved.

`POST /api/recommend` requires a valid `x-api-key` matching `BACKEND_SHARED_SECRET` and a JSON content type. The endpoint accepts at most 16 KiB of JSON. `postId` must contain 1–40 non-whitespace characters; `title` is limited to 300 characters and `body` to 2000 characters. Empty title and body return a no-match without contacting the LLM.

```json
{"postId":"example","title":"Example title","body":"Example post"}
```

The response contract is unchanged:

- Match: `{"match":true,"appId":"mungo","reply":"..."}`
- No match: `{"match":false,"appId":null,"reply":null}`

Invalid input returns 400, invalid authentication 401, unsupported methods 405, unsupported content types 415, oversized requests 413, provider rate limits 429, and other provider/configuration failures 502. Provider failures are retried at most once when transient or when the response is unusable. Retry delays are bounded to one second; rejected provider requests and refusals are not retried.

AI explanations are cleaned before they are added to Markdown: control characters and URLs are removed or neutralized, Markdown syntax is escaped, and the source text is capped at 300 characters. App names, links, and feature bullets come from the validated catalog.

## Privacy and prompt handling

Routine API decision logs contain only the decision, selected catalog app ID, and timestamp. They do not include caller-supplied post IDs or post content. OpenRouter attempt diagnostics contain attempt number, HTTP status, request ID, finish reason, content presence, and a bounded failure category. They never contain the API key, prompt, or model output. Provider response bodies are not logged.

Trusted selection rules are sent as a system instruction. Catalog and Reddit post fields are serialized as JSON in a separate user message. Instructions embedded in Reddit content are treated as untrusted data. The model response must pass strict JSON schema validation, and unknown app IDs become a no-match.

## Development and verification

- `npm run build` compiles the backend TypeScript.
- `npm test` runs the mocked unit suite; tests do not call OpenRouter.
- `npm run sync-knowledge` validates and copies `../knowledge/apps.json` into `data/apps.json` without changing the source.
- `npm run eval` uses the 20 cases in `../knowledge/test-posts.json` against `BACKEND_URL`, with `BACKEND_SHARED_SECRET` read from the environment. Evaluation sends requests to the configured URL; do not point it at production without intending to run those requests.
- `npm start` starts Vercel's local development server.

## Vercel setup

Set `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, and `BACKEND_SHARED_SECRET` in the appropriate Vercel environments. Keep credentials in Vercel settings, not in Git. Ensure the validated `data/apps.json` is included in the function bundle. After deployment, check `/api/health` and `/api/hello`, then make an authenticated recommendation request using the documented response contract.

## Known limitations

The catalog has limited verified detail, so the model must return no-match when the available facts do not support a recommendation. The evaluation data contains binary categories but no expected app IDs, so wrong-app accuracy cannot be measured. The endpoint has no persistent request rate limiter; upstream 429 responses are returned safely.
