# Japan 2027 places

A map of the places our group chat shared for a Japan trip, filterable by type, who shared it, and toddler-friendly picks.

Map outline: Global Map Japan © Geospatial Information Authority of Japan, via jpn-atlas (BSD). Locations: Geolonia address data (CC BY 4.0).

## Voting

Signed-in members of the group can star places (their initials show under the star), sort by "Most starred", and add places that aren't on the map yet. An added place gets a pin when its address can be found (`api/src/geo.ts`, `api/src/english.ts`): a Japanese address goes straight to the Geolonia address data; an English one is turned into Japanese through its postcode (Japan Post data via jp-postal-code-api) or, without a postcode, OpenStreetMap's Nominatim, then placed with Geolonia. Otherwise it is "Not on the map". Pins never come from Google.

- Data: since 2026-12-23 the places, post links and tips live in Postgres, not in `index.html`. The page loads them from `GET /places` and keeps only the map labels and outline. Tables: `places` (the chat's places plus those added through the form, which have `added_by`), `posts`, `extras` (still-need-a-location, tips, not-a-place) and `place_stars` (place id + voter). To fix a note or remove a place, edit the row in the Neon console (project `japan-2027`); stars follow the place id, so renaming is safe. `api/scripts/import-places.mjs` did the one-time move; the old tables were dropped afterwards.
- Backend: `api/`, a Hono app deployed as the Neon Function `votes` in that project (branch `main`).
- Sign-in: every API call checks the voter's name against `ALLOWED_NAMES` and the shared 4-digit `TRIP_PASSCODE`. Both are function secrets kept in `api/.env` (gitignored) and never appear in the page or this repo. Stars (initials only) are public through `GET /places`, so visitors who aren't signed in see them too; added places and starring need sign-in. The browser remembers the name and passcode in localStorage. The API returns initials only, and allows requests from rchhay.github.io and localhost.
- Where the passcode is: `api/.env` on Rathanak's Mac (`/Users/rchhay/codebase/japan-2027-map/api/.env`), as `TRIP_PASSCODE=`; the names are on the `ALLOWED_NAMES=` line. The file is gitignored, so it is not on GitHub and a fresh clone won't have it. The live copy is the `votes` function's environment in Neon, set from that file on each deploy. If the file is lost, create `api/.env` with a new `TRIP_PASSCODE` and `ALLOWED_NAMES`, run `npx neon env pull` in `api/` for the database settings, deploy, and tell the group the new passcode.
- Deploy after changing `api/`: `cd api && npm install && npx neon deploy --env .env` (needs Node 20.19+ and `npx neon auth` once). To change the passcode or the names, edit `api/.env` and deploy again.
- Hotels: the group's eight hotels are places with category `hotel` ("Our hotels"), added 2026-12-23 and visible to everyone. Their pins come from each hotel's published address via Geolonia; the Google Maps share links are kept only as links.

## Services we use

Everything runs on free plans. Nothing here needs a credit card.

### GitHub: code and the page
- Repo: <https://github.com/rchhay/japan-2027-map>
- **GitHub Pages** serves the page at <https://rchhay.github.io/japan-2027-map/>. It publishes `index.html` and `map.json` from the `main` branch root, so pushing to `main` updates the site within a minute or two. Settings: <https://github.com/rchhay/japan-2027-map/settings/pages>
- `api/` lives in the same repo but GitHub doesn't run it; it is deployed to Neon (below).

### Neon: database and API
- Console: <https://console.neon.tech/app/projects/wild-wind-80045301> (project `japan-2027`, region AWS US East 1, branch `main`)
- **Postgres** holds the places, posts, tips and stars (see "Data" above). Edit rows in the console's Tables view or SQL Editor.
- **Neon Functions** runs `api/` as the function `votes` at <https://br-lively-violet-bl98jovn-votes.compute.c-17.us-east-1.aws.neon.tech> (`/healthz` checks it's up). Its secrets (`ALLOWED_NAMES`, `TRIP_PASSCODE`) are set at deploy time from `api/.env`.
- **Neon CLI** (`npx neon`, from `api/package.json`) deploys it. The folder is linked to the project through `api/.neon`.
- Free plan: the database sleeps after 5 idle minutes and wakes on the next request (a few seconds). Usage: Neon console → Billing. Docs: <https://neon.com/docs/compute/functions/overview>, <https://neon.com/docs/introduction/plans>

### Address lookup (only when someone adds a place with an address)
- **Geolonia address data** turns a Japanese address into a point: library <https://github.com/geolonia/normalize-japanese-addresses>, data from `japanese-addresses-v2.geoloniamaps.com` (CC BY 4.0).
- **jp-postal-code-api** turns a postcode into the Japanese area name for English addresses: <https://github.com/ttskch/jp-postal-code-api> (Japan Post data).
- **Nominatim (OpenStreetMap)** is the fallback for English addresses without a postcode: <https://nominatim.openstreetmap.org> (© OpenStreetMap contributors, ODbL; usage policy <https://operations.osmfoundation.org/policies/nominatim/>).

### In the page
- **Map outline** (`map.json`): Global Map Japan © GSI, via jpn-atlas (BSD). Drawn locally; there is no map tile service.
- **Google Fonts** serves the Zen Kaku Gothic New font.
- **Google Maps** only as outbound "Google Maps" links on each place. No Google data is used for pins.
