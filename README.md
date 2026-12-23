# Japan 2027 places

A map of the places our group chat shared for a Japan trip, filterable by type, who shared it, and toddler-friendly picks.

Map outline: Global Map Japan © Geospatial Information Authority of Japan, via jpn-atlas (BSD). Locations: Geolonia address data (CC BY 4.0).

## Voting

Signed-in members of the group can star places (their initials show under the star), sort by "Most starred", and add places that aren't on the map yet. An added place gets a pin when its address can be found (`api/src/geo.ts`, `api/src/english.ts`): a Japanese address goes straight to the Geolonia address data; an English one is turned into Japanese through its postcode (Japan Post data via jp-postal-code-api) or, without a postcode, OpenStreetMap's Nominatim, then placed with Geolonia. Otherwise it is "Not on the map". Pins never come from Google.

- Data: since 2026-12-23 the places, post links and tips live in Postgres, not in `index.html`. The page loads them from `GET /places` and keeps only the map labels and outline. Tables: `places` (the chat's places plus those added through the form, which have `added_by`), `posts`, `extras` (still-need-a-location, tips, not-a-place) and `place_stars` (place id + voter). To fix a note or remove a place, edit the row in the Neon console (project `japan-2027`); stars follow the place id, so renaming is safe. `api/scripts/import-places.mjs` did the one-time move; the old tables were dropped afterwards.
- Backend: `api/`, a Hono app deployed as the Neon Function `votes` in that project (branch `main`).
- Sign-in: every API call checks the voter's name against `ALLOWED_NAMES` and the shared 4-digit `TRIP_PASSCODE`. Both are function secrets kept in `api/.env` (gitignored) and never appear in the page or this repo. Stars (initials only) are public through `GET /stars`, so visitors who aren't signed in see them too; added places and starring need sign-in. The browser remembers the name and passcode in localStorage. The API returns initials only, and allows requests from rchhay.github.io and localhost.
- Deploy after changing `api/`: `cd api && npm install && npx neon deploy --env .env` (needs Node 20.19+ and `npx neon auth` once). To change the passcode or the names, edit `api/.env` and deploy again.
- Hotels: the group's eight hotels are places with category `hotel` ("Our hotels"), added 2026-12-23 and shown only after sign-in. Their pins come from each hotel's published address via Geolonia; the Google Maps share links are kept only as links.
