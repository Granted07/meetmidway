# MeetMidway

Find a meeting spot for two to eight people, either on one screen or in a live room. Search cafés, restaurants, parks, pubs and clubs. When Google Places is configured, you can also search by name or type.

## Run locally

Use Node.js 22.17 or later and npm. Start with a clean checkout.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For optional integrations, copy `.env.example` to `.env.local`, fill in the relevant keys and restart. Preserve any existing local configuration. Set the Google key before building to enable the custom search field on the home page.

- **Solo search** works without paid keys using OpenStreetMap data via Overpass, Photon and Nominatim. Public endpoints may be slow or unavailable. Use suitable providers for production traffic.
- **Routing** uses OSRM driving estimates. Point `OSRM_BASE_URL` at your own instance for production. Dotted lines are placeholders when a road route is loading or unavailable.
- **Live rooms and shared provider budgets** require [Supabase setup](SUPABASE_SETUP.md). The migration must run before the updated app starts using the database.
- **Paid providers** use a shared database reservation per request. Without a shared store, development can use process-local counters, and production skips paid requests. A database failure blocks paid calls. App counters are independent of charges elsewhere on a provider account. Configure provider-side quotas too.

## How search works

1. Enter starting points or coordinates, choose a suggestion, or use device location. Fine-tune a selected point with the map pin.
2. Choose a category and a goal. **Shortest longest trip** minimizes the longest individual drive. **Least total travel** minimizes combined driving time. The other travel metric breaks ties, then review quality.
3. The app looks near the geometric median and, when more than 1.5 km away from it, the midpoint of the two most distant starts. It checks road travel times for available candidates. Results are estimates within this pool.
4. Up to eight places appear initially. Select a card to see routes, switch goals to reorder, or show more places. Editing an address or category clears prior results.

## Location sharing

A host creates a room, then shares the five-character code or link. Participants choose a starting point and explicitly share it. The default rounds both coordinates to two decimal places and replaces the address with an area label. Participants may choose an exact pin instead. Anyone who joins can see the shared point and name. Device location is requested only after a user action. Address suggestions, reverse geocoding and routing may send location data to mapping providers.

Editing or clearing a shared location, leaving, or changing membership invalidates the saved recommendations. Ending a room clears shared pins and results. Room access expires after 24 hours. See the setup guide for cleanup scheduling.

## Checks

```sh
npm run lint
npm test
npm run build
npm run test:e2e
```

`npm run check` runs the sequence. The browser tests use installed Edge on Windows or Playwright Chromium elsewhere. Install the latter with `npx playwright install chromium` if needed. They run a local production build, simulate provider responses and do not require a hosted database. Database tests use disposable Postgres via PGlite and simulated Supabase roles.

Built with Next.js, React 19, TypeScript, Leaflet, Three.js and Supabase. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
