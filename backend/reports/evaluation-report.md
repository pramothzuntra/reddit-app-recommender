# Evaluation report

**Status: blocked; no endpoint requests were sent.**

The evaluator is configured for the 20 posts in `knowledge/test-posts.json`, but this workspace has no `BACKEND_SHARED_SECRET`, `BACKEND_URL`, or local `.env` file. No credentials were generated or exposed. Actual deployed accuracy, false positives and misses are therefore unavailable.

| Measure | Result |
|---|---:|
| Test posts available | 20 |
| Requests sent | 0 |
| Matching accuracy | Not measured |
| False positives | Not measured |
| Missed recommendations | Not measured |
| Wrong app recommendations | Not measurable; expected app IDs are absent |

The labels support binary evaluation: `match` is positive; `off_topic`, `near_miss` and `not_request` are no-match. After configuring `BACKEND_URL` and `BACKEND_SHARED_SECRET`, run `npm run eval` from `backend/`. The evaluator waits at least four seconds between requests and stops when rate limited. Do not run it more than twice per day.
