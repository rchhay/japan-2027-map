# Japan 2027 places

A map of the places our group chat shared for a Japan trip, filterable by type, who shared it, and toddler-friendly picks.

Map outline: Global Map Japan © Geospatial Information Authority of Japan, via jpn-atlas (BSD). Locations: Geolonia address data (CC BY 4.0).

## Voting

Signed-in members of the group can star places (their initials show under the star), sort by "Most starred", and add places that aren't on the map yet. An added place gets a pin when its address can be found (`api/src/geo.ts`, `api/src/english.ts`): a Japanese address goes straight to the Geolonia address data; an English one is turned into Japanese through its postcode (Japan Post data via jp-postal-code-api) or, without a postcode, OpenStreetMap's Nominatim, then placed with Geolonia. Otherwise it is "Not on the map". Pins never come from Google.

- Backend: `api/`, a Hono app deployed as the Neon Function `votes` in the Neon project `japan-2027` (branch `main`), with two tables, `stars` (place name + voter) and `added_places`. Stars on map places are keyed by the place's name, so renaming a place in `index.html` drops its stars.
- Sign-in: every API call checks the voter's name against `ALLOWED_NAMES` and the shared 4-digit `TRIP_PASSCODE`. Both are function secrets kept in `api/.env` (gitignored) and never appear in the page or this repo. Stars (initials only) are public through `GET /stars`, so visitors who aren't signed in see them too; added places and starring need sign-in. The browser remembers the name and passcode in localStorage. The API returns initials only, and allows requests from rchhay.github.io and localhost.
- Deploy after changing `api/`: `cd api && npm install && npx neon deploy --env .env` (needs Node 20.19+ and `npx neon auth` once). To change the passcode or the names, edit `api/.env` and deploy again.
