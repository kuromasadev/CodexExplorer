# StoryGraph calendar activity (2026)

Supplemental resource for Alberto's Library / Reading Observatory. Manually transcribed from eleven user-supplied StoryGraph monthly reading-calendar images in a shared Google Photos album, accessed 2026-12-18. Calendar headers, not photo creation times, determine the dates. Coverage is 2026-01-01 through 2026-11-30; no December calendar was supplied. Raw photos, private journal entries and the album's sharing URL are not committed.

## Files

- `storygraph_calendar_daily_2026.csv`: one row per covered calendar date (334). Pages and audiobook minutes are separate quantities; never add them directly or treat minutes as pages.
- `storygraph_calendar_monthly_2026.csv`: derived monthly totals, counts of covered, measured and marker-only days, and the calendar's highlighted date. Derived exclusively from the daily file.
- `storygraph_calendar_books_2026.csv`: one row per cover shown in a month's calendar legend (64, of which 62 are identified). Book IDs join to `../catalog.json` where matched. Monthly appearance is not a unique book count. Status and star rating are the values shown on the image, not necessarily the latest catalog status. A pictured completion or DNF marker supplies an event date only where directly visible. All 31 identified read-event dates agree with the baseline catalog's last completion date; one visible DNF date is retained. The image for Carl's Doomsday Scenario shows Read without a rating; its later catalog rating is not backfilled. One possible cover match and one unresolved cover are retained without a definitive ID.

## Daily fields

| Field | Interpretation |
| --- | --- |
| date | ISO local calendar day; no timestamp or time zone conversion applied. |
| pages_read | Printed daily pages, summed across books. 0 means no page count is printed on a measured/blank day. |
| minutes_listened | Printed daily audiobook minutes, summed across books. 0 means no minute count is printed on a measured/blank day. |
| activity_state | measured = at least one numeric count visible; marker_only = activity bar visible but no numeric count, both quantities blank; no_visible_activity = no visible bar or numeric value. The last is not proof of no actual reading. |
| calendar_highlight | True if the image shows a trophy on the date, as printed. This is not a computed combined pages/minutes measure. |
| source_month | Calendar month, YYYY-MM. |

## Quality checks and limitations

The month grids were transcribed visually and checked against date positions and the printed icons. The records contain 234 measured days, one marker-only day (August 5) and 99 days with no visible activity. Monthly totals sum to 8,473 printed pages and 14,598 printed minutes (243.3 hours); unknown values do not contribute. These are transcribed log totals, not necessarily complete real reading volume. The strongest date-level metrics are daily volumes, monthly/ISO-week/year rollups, weekday comparisons, modality, and logged-activity streaks. November 29 has the largest printed page total (377); September 8 has the largest printed audiobook total (483 minutes).

The calendar does not expose actual session timestamps, AM/PM, session count/duration for print books, individual journal entries, reading notes, starting/ending page positions, or a trustworthy per-book allocation for multi-book days. Colored bars indicate book appearances/activity but some colors are similar and totals are daily aggregates; this initial extraction does not turn them into inferred per-book page or minute counts. Do not treat Google Photos capture timestamps as reading-session times.

## Quarterly update and future journal integration

Append newly covered dates after reviewing overlaps; when replacing a month from a revised image, replace that month as a unit and recalculate its monthly aggregate. Preserve missing months as missing rather than creating zero rows. Keep the calendar resource distinct from journal session data. If a future official journal export has per-session increments, timestamps and book IDs, reconcile daily aggregate values for overlapping dates and flag conflicts; do not sum both datasets. Book cover badges are secondary evidence to the eventual official journal/catalog export. Treat day slice as unknown until an actual timestamp exists. Keep raw exports and private notes outside public Git history.

These CSVs are resources only: no changes to `app.js` or live dashboard calculations are made by this import. The repository is public, so the files contain only the requested transcribed summaries and visible catalog milestones.
