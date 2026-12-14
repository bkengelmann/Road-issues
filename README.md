# Close Call

Report a near miss or a road hazard on a map, before it turns into a crash.

People pick the spot (search an address or an intersection like `41st & Louise`, use their location, or tap the map and drag the pin), say what kind of problem it is and what's dangerous, and optionally add when it's worst, the conditions, how they travel, a photo and contact info. Reviewers see every report on a map and a list, mark them reviewed, and export CSV (Excel) or GeoJSON (GIS).

Independent project. Not affiliated with any government agency.

## Where reports go

- **Now:** with `endpoint` blank in `config.js`, reports are saved on the device that made them (IndexedDB). The Reports tab shows them; Backup/Import moves them between devices.
- **Google Sheet:** set `endpoint` to a Google Apps Script web app (see `backend/README.md`). Each report is saved on the device and also sent to the sheet; if the phone is offline it sends later.

## Files

`index.html`, `style.css`, `app.js` (screens), `geo.js` (search, intersections, street names), `store.js` (saving, sending, export), `config.js` (settings), `sw.js` (offline), `manifest.webmanifest`, `icons/`, `vendor/leaflet/` (Leaflet 1.9.4, BSD-2), `backend/` (Google Sheet script).

## Map and search services

Map tiles come from OpenStreetMap and search from Nominatim. Both are free and need no key, but their usage policies only cover light use: search runs only when someone presses Find, at most once a second. A real public launch should switch `tileUrl` and `nominatimUrl` to a paid provider (MapTiler, Stadia, LocationIQ and others have free tiers in the tens of thousands of requests a month).

The Map / Aerial switch (top right of each map) shows USDA aerial photos from the USGS National Map. They're public domain and need no key, but cover the US only, and around Sioux Falls the sharpest tiles are zoom 16, so the photo softens when you zoom in close. The choice is remembered on the device. Settings are `aerialUrl`, `aerialAttribution` and `aerialMaxNativeZoom` in `config.js`; leave `aerialUrl` blank to hide the switch.

Intersection search looks up both streets near the visible map and finds where they meet. It works best with the city added (`41st & Louise, Sioux Falls`) or with the map already showing the right area.

## Tests

```
node tests/geo_test.js
node tests/store_test.js
CHROMIUM=1 node tests/e2e.mjs      # needs playwright-core and @sparticuz/chromium
```
