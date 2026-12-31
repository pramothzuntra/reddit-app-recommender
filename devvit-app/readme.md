# Base App Recommender - Devvit integration

This Devvit Web app listens for Reddit's `onPostCreate` event and forwards post
title/body to the recommendation backend. It waits for Reddit's platform safety
verification before considering a post. It creates a comment only when the
backend returns a validated match. The `onPostDelete` handler removes that
post's Redis idempotency key. Automatic recommendations are disabled by default
by the `recommendationsEnabled` subreddit setting.

The default post view is informational. The starter game, counter API, and
custom-post menu action have been removed.

## Configuration

The backend shared secret is an app-scoped Devvit secret named
`backendSharedSecret`; it is never included in the client bundle or source.
Build with `npm test`; after an authorized app installation exists, set the
secret through the Devvit CLI (`npx devvit settings set backendSharedSecret`).
Enter the existing backend secret only at the CLI prompt. Do not commit it or
put it in `devvit.json`. Keep the subreddit `recommendationsEnabled` setting
off until app/domain approvals and moderator authorization are confirmed.

Subreddit moderators can manage `recommendationsEnabled` and `dailyCap` in
the app's installation settings. Recommendations default to off. The cap
defaults to 20 replies per rolling 24 hours and accepts whole numbers from 1
to 100; invalid values fall back to 20. These controls use Devvit's
moderator-only settings UI, and the app exposes no HTTP endpoint for changing
them. The global `botName` defaults to the Devvit app account slug
`base-app-recommender`; reply attribution uses this validated setting.

`devvit.json` requests HTTP access to the exact production backend hostname.
Reddit must approve this domain request before the Devvit app can make the
production call. The backend host and route are fixed in server code.

## Verification and safety

- `npm test` checks types, lint, unit tests, and both bundles.
- `npm run test:unit` includes mocked request, response, failure, and duplicate
  delivery and post-deletion cleanup tests. It does not contact Reddit or
  production.
- `npm run playtest` and `npm run publish` are intentionally not part of local
  verification; do not run them without authorization to install/test or publish
  the trigger that can post public comments.
