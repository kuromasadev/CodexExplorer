# Alberto’s Library — Reading Observatory v2

This directory is the GitHub Pages project. No build step or API key is needed to view it. Serve it over HTTP (e.g. `python -m http.server 8000` from the repository root, then open `/Library/`).

## Quarterly refresh

1. Download a full StoryGraph CSV. Keep the raw CSV privately; do not commit private notes, reviews or journal logs.
2. Keep a snapshot of the previous `catalog.json` and `metadata.json` in Git history, then run `python Library/enrich.py --csv /path/to/storygraph.csv` from the repository root. The importer reads the header names used by StoryGraph (Title, Authors, ISBN/UID, Read Status, Star Rating, Dates Read/Last Date Read, Date Added, Moods, Pace, Format, Owned?). It preserves IDs by edition ISBN or normalized title and author, then groups multiple rows of the same normalized title and author. Review duplicates/edition variants and changed statuses after import. It preserves separate editorial discoveries as long as they are not present in the new export.
3. The enrichment script performs ISBN-validated Open Library work and edition searches, falls back to title plus author, retrieves author identifiers, and caches public bibliographic metadata. Use `--force` to explicitly refresh existing matches. It sends only public bibliographic search keys to Open Library, not reading ratings, dates, notes or progress. Publisher/library data in `supplemental.json` is retained for unmatched works.
4. Verify counts, dates, ratings, metadata match quality, any source availability, and changes to `universes.json` before committing. If a title is a possible match rather than confirmed, retain that qualification. Commit only this folder and publish to Pages.
5. Every quarter, the user can supply a fresh full export to Clara for the same process. No authentication secrets or automatic account scraping are needed.

## Data model

- `catalog.json`: source snapshot (128 StoryGraph-derived records, 12 separate editorial discoveries at v2 launch). The original raw export was not available in this repository; this baseline was reconstructed from the original website's embedded normalized StoryGraph data. The original website IDs are preserved. Catalog counts include existing edition/title variants (e.g. Tempest Runner), so they are record counts rather than guaranteed unique literary works.
- `metadata.json`: linked, cached Open Library works, editions, public author facts, subject tags, first-publication dates, cover URLs, page counts, work median pages, community rating/vote counts, and supplemental publisher/library links. Public metadata is independently sourced; community ratings are distinct from your rating. Some bibliographic fields are incomplete, noisy, or edition dependent. Author keys may include collaborators; profiles are shown for the export's listed author(s).
- `supplemental.json`: explicit supplemental bibliographic evidence, keyed by stable book ID. Title-only match with missing author is labeled likely, not verified.
- `universes.json`: sourced editorial world/series associations. Tracked progress is not full canonical series progress. Theme bridges are interpretive, not objectively exhaustive.
- `app.js`, `styles.css`, `index.html`: front end. All analytics are computed client-side; discovery suggestions are excluded from personal metrics.
- Local storage contains Next Up flags and private optional journal/session log; v1 Next Up flags are migrated. Older gift tracker remains in backups, no longer a primary interface.

## Time and journal data

The inherited snapshot has dates for 62 of 74 completed titles (60 full dates, 2 month-only dates); only the last completion is preserved. Date-only data cannot support actual session length, pages read per day, streaks, rereads missing from the source, or AM/PM. Completion charts support calendar year, month, ISO week, day and Unknown day slice; month-only entries retain unknown week/day. Actual journal/session metrics require supplemental records. The StoryGraph profile redirected to sign-in on the public-access attempt; no journal entries were collected. For journals, upload structured JSON or CSV through Data & Refresh; this is device-local, not published. A CSV may have bookId or bookTitle, datetime (local YYYY-MM-DDTHH:mm) or date and time, minutes and pages (session increment, not cumulative progress). Date-only entries count with unknown time. Backup and restore supported. If a later journal export includes timestamps, we can normalize it to this contract. No synthetic AM/PM allocation.

## Verification

Use the Overview to compare counts with the catalog; test book details, search, author and world views, garden node selection, year/month/week/day/slice grouping, and session import/export. Check desktop and mobile layouts. Public GitHub Pages is public; this app retains `noindex,nofollow` but that is not access control.
