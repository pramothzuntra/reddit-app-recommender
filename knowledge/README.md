# Knowledge catalog

`apps.json` is the source of truth for app information used by the recommendation backend. The backend's Zod definition in `backend/src/schema.ts` is authoritative for allowed fields and data types. `knowledge/scripts/validate.ts` applies that schema and adds repository-level checks for HTTPS links, duplicate IDs, duplicate records, and unexpected fields.

## App fields

Every app requires:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | non-empty string | Stable identifier returned by the recommendation service. IDs must be unique. |
| `name` | non-empty string | Name shown in a recommendation. |
| `link` | URL string | App-owned or official listing link. The validator requires HTTPS. |

Optional current catalog fields:

| Field | Type | Purpose |
| --- | --- | --- |
| `keywords` | array of non-empty strings | Terms that describe relevant needs. |
| `exclusions` | array of non-empty strings | Needs for which the app should not be recommended. |
| `description` | non-empty string | Factual overview of the app. |
| `mainFeatures` | array of non-empty strings | Verified capabilities that may appear in a reply. |
| `useCases` | array of non-empty strings | Situations the app supports. |
| `targetUsers` | array of non-empty strings | Intended user groups. |
| `limitations` | array of non-empty strings | Known caveats that affect suitability. |

The backend schema also accepts the legacy optional fields `summary` (non-empty string), `features` (array of non-empty strings), and `not_for` (array of strings). Keep these only when maintaining an existing catalog entry that uses them. Do not add fields outside the backend schema.

The backend schema defines no maximum text lengths for app catalog fields. Do not infer limits from the separate Reddit request or generated explanation limits.

## Validate and sync

Run these commands from `backend/` in PowerShell or another Windows shell:

```powershell
node --experimental-strip-types ../knowledge/scripts/validate.ts
npm run sync-knowledge
```

Validation reads `../knowledge/apps.json`, checks it against the backend schema, and checks HTTPS links, unique IDs, duplicate records, and unexpected fields. Sync validates again and copies the source JSON structure to `backend/data/apps.json`. It prints whether the destination was updated or already current. Devvit does not keep a catalog copy; its server calls the backend API.

After catalog edits, run `npm run build` and `npm test` from `backend/`. The validation command is a local data check and makes no network calls.

## App catalog sign-off

The sign-off status below records whether a catalog entry has been reviewed by the app owner or an authorized project reviewer. Do not mark a row complete without that review.

| ID | App | Link and claims reviewed | Reviewer | Date | Status |
| --- | --- | --- | --- | --- | --- |
| `mungo` | Mungo | Pending | — | — | Awaiting sign-off |
| `rentit` | RentIt | Pending | — | — | Awaiting sign-off |
