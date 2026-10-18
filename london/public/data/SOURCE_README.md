# England anniversary attraction directory

`attractions.json` is the import-ready directory. Each entry has a stable id, category, scope, coordinates or geocoding query, access modes, nearest transit and walking estimate, best visit time, reservation guidance, priority, notes, reference URL, and image metadata.

**Image policy:** Wikimedia Commons search links are included for every attraction, but are **not direct image files**. Direct `images[0].url` is populated only for independently verified image URLs. If your Codex application needs actual image thumbnails for every entry, run an image-lookup step using Commons/Wikimedia API and store attribution/license metadata before redistribution.

**Transit:** `near_transit=YES` means an estimated <=20-minute walk from a named station/stop. A rail-to-bus shuttle interchange does not count as walking distance. All times are estimates; no live route calculations were made.

**Scope:** Ireland alternatives are included for completeness but marked `trip_scope=ireland`, `planning_status=excluded`.
