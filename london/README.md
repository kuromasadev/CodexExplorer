# London, together

A map-based ten-day England anniversary planner in `CodexExplorer/london`.
The original 93 attraction IDs are preserved in `public/data/attractions.json`, expanded to 175 records (including all 14 saved Maps places, friend recommendations, and the December 26 shortlist).

## Run

Requires Node.js 22.6 or later; no npm packages need installing.

```sh
cd london
npm start
```

Open http://127.0.0.1:3000. `npm run dev` restarts the server on source changes.
Use `PORT` and `HOST` to change the listener; localhost is the default.

## Plan

- Ten days initially span October 9–18, 2027, including departure day. UK arrival is October 10. Change the start date in Trip settings.
- Search and filter by priority, recommendation source (including **December 26 shortlist**), best visit time, reservation guidance or booking status, transportation modes and transit proximity, geography, assumed visit length, and unscheduled status. Excluded source options stay hidden until enabled.
- Drag a directory card onto a day tab or the selected day's list. Drag stops to reorder or move them between days in All days. The + buttons, move-to-day menus, and earlier/later buttons provide touch and keyboard alternatives.
- Click a place for its source details, edit priority or booking status, and open its website or Google Maps. Booking flags are manual records; this application does not make reservations.
- Visit durations are editable category-based assumptions, not verified opening hours or booked slots. Day start times use Europe/London, including British Summer Time.
- Plans, booking flags, priorities and visit durations save in this browser's local storage. Export JSON for backup or transfer; import validates all ten days and asks before replacing the current plan. No itinerary is synced to a server.
- Pins use approximate source coordinates; locations marked TBA remain unpinned. Dashed connectors show stop order only. Transportation accessibility means listed modes and proximity, not verified wheelchair or step-free access.

## Google Maps totals

Without a key the planner shows **rough estimates** based on straight-line distance, assumed detours/speeds and a generic transit transfer allowance. They are not routed times. Missing coordinates produce unavailable totals instead of an invented journey. Per-leg Google Maps links always work.

For automatic walking, driving and transit totals:

1. Enable billing and **Routes API** in a Google Cloud project.
2. Copy `.env.example` to `.env` and set `GOOGLE_MAPS_API_KEY`.
3. Restart `npm start`. The key stays server-side and is never sent to the browser, committed or included in itinerary exports. Restrict the key to Routes API and the server's IP where applicable.
4. Add at least two stops and click **Compare with Google Maps**.

The server calls Compute Routes for each consecutive pair and each mode; a comparison with N stops uses up to `3 × (N−1)` billable requests. Calls run sequentially within each mode so transit departure times include preceding visit durations and travel. Comparisons support 2–20 stops. One comparison runs at a time. Results stay in memory and are invalidated after itinerary edits; nothing is fetched automatically as you drag.

Totals cover travel **between selected stops**, excluding accommodation/airport legs unless those are selected, pickup wait, parking, fares and visit durations. Uber / drive is Google's driving estimate, not Uber availability, pickup ETA or pricing. A missing leg makes that mode's total unavailable; partial results and errors are visible in leg details. Future traffic and services are predictions. Google output is displayed as attributed text; the OpenStreetMap layer displays only original directory coordinates and approximate order connectors, not Google route geometry.

Google transit supports seven days in the past through 100 days in the future. The October 2027 trip is outside that window at creation. The app reports this rather than substituting a different date. For a rough Google comparison now, explicitly select a nearer **Google comparison date** in Trip settings. That optional override affects routing only, is visibly labeled with returned Google results, and resets on reload/import.

Documentation: [Routes API key setup](https://developers.google.com/maps/documentation/routes/get-api-key), [Compute Routes](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes), [transit routes and date limits](https://developers.google.com/maps/documentation/routes/transit-route).

## Hosting

The repository's shared Pages workflow copies only `london/public/` into `_site/london/`, alongside the existing Disney planner. Relative URLs support https://kuromasadev.github.io/CodexExplorer/london/.

GitHub Pages is static: directory, maps, filtering, ten-day planning, local persistence, exports and external Maps links work there. Automatic Google totals require running `server.mjs` locally with the key; Pages does not host that API. No environment file or backend code is included in the London Pages artifact.

Leaflet 1.9.4 is vendored with its license. Map tiles use OpenStreetMap with visible attribution and ordinary browser caching; there is no tile prefetching. Internet access is required for tiles and Google links. The UI uses system fallbacks if Google Fonts is unavailable. The source README and image policy are retained; no Commons search URL is treated as an image file.

## Verify

```sh
npm run check
npm test
```

Tests cover directory filters/exclusions, drag order and cross-day moves, missing-coordinate totals, itinerary import validation, London time zones, and mocked Google routing, including partial failures, date limits and sequential departures. Real Google routing requires a configured key and billing; mocked checks do not verify account access or live timetables.

## Lodging comparison

Use **Where to stay** to compare seven London hotel areas. Select geographic clusters manually or use the scheduled first/last stop of each nonempty day. Oxford/Windsor, Watford and York visits are represented by their London departure gateways. The tool uses explicit illustrative one-way minutes, not a transit routing API, and only compares local hotel access, not onward trains, fares, hotel prices, intra-day travel or accommodation moves. Skip unsupported/missing locations rather than inventing routes. The saved itinerary and ten-day canvas are unchanged.
