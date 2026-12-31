# Reddit App Recommender

This Devvit Web app checks new subreddit posts for requests that match an app in the project catalog. When recommendations are enabled and the backend returns a valid match, the app posts one recommendation comment as its Devvit app account. No match means no comment.

## How it works

The `onPostCreate` trigger receives the post ID, title, and body after Reddit creates the post. The app skips bot-owned, NSFW, deleted, spam, and removed posts. It does not skip posts just because their author is a moderator.

When enabled, the app sends the post ID, title, and body over HTTPS to `https://reddit-app-recommender-backend.vercel.app/api/recommend`, authenticated with the server-side `backendSharedSecret`. The backend performs the live recommendation using its configured Gemini service and validated app catalog. A valid match includes an explanation, catalog app link, and reply text; the Devvit app submits that text with `runAs: 'APP'`. The local matcher in `src/server/local-matcher.ts` is used by the offline evaluator only; it is not the live trigger's recommendation engine.

## Configuration and moderator controls

The backend must have `BACKEND_SHARED_SECRET` configured, and Devvit's global `backendSharedSecret` must hold the matching value. The value is a secret: never put it in this README, source code, or client files. The app also requests HTTP access to the backend hostname; Reddit must approve that domain before requests can succeed.

Subreddit moderators manage these installation settings in Devvit's app settings:

- `recommendationsEnabled` is **false by default**. A moderator can turn recommendations on or off. To turn the bot off, set it to false; no new recommendation comments will be submitted.
- `dailyCap` defaults to **20 replies in any rolling 24-hour period**. Set a whole number from 1 to 100. Missing or invalid values safely fall back to 20.

The global `botName` defaults to the app account slug `base-app-recommender`. It controls the account name shown in the reply footer. The app exposes no HTTP endpoint for changing these settings. App installation settings are managed through Devvit's moderator-facing interface.

## Safety, data, and privacy

The app install trigger does not create a comment. Per-post Redis idempotency keys use `recommendation:handled:<postId>` and expire after 7 days. The daily cap uses anonymous `recommendation:reply-cap:<slot>` keys that expire after 24 hours. Redis stores no post text or username. When Reddit sends `onPostDelete`, the app removes that post's idempotency key; anonymous cap slots expire normally.

Post title and body are sent to the backend for a live decision when recommendations are enabled. The Devvit app logs only outcome or error categories, not post text, usernames, or secrets. The backend logs decision metadata and bounded provider diagnostics, not the prompt or model output. This README does not make claims about retention by external services.

## Development and issues

From this directory, install dependencies with `npm ci`. Run `npm test` for type checking, lint, unit tests, and client/server builds. Run `npm run eval:local` to evaluate the local matcher against the root `knowledge/test-posts.json` dataset; this command is offline and does not test the live backend.

Report bugs or documentation issues at [GitHub Issues](https://github.com/pramothzuntra/reddit-app-recommender/issues). Do not include secrets, credentials, or private post content in an issue.
