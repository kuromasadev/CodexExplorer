#!/usr/bin/env python3
"""Validate a Library snapshot locally before publishing a quarterly refresh."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from enrich import norm, periods

HERE = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--csv', type=Path, help='Private source StoryGraph export')
parser.add_argument('--previous', type=Path, help='Previous catalog snapshot for stable-ID check')
args = parser.parse_args()
catalog = json.loads((HERE / 'catalog.json').read_text())
library = [b for b in catalog if b['source'] == 'StoryGraph export']
assert len({b['id'] for b in catalog}) == len(catalog), 'Duplicate IDs'
key = lambda b: (norm(b['title']), norm(b['author']))
assert len({key(b) for b in library}) == len(library), 'Duplicate title/author keys'
for b in library:
    assert not ({'review', 'contentWarnings', 'contentWarningDescription'} & b.keys()), 'Private fields present'
    assert b['editions'] == len(b['editionRecords']), f"Edition count mismatch: {b['title']}"
    assert b['readDates'] == sorted({p['end'] for p in b['readingPeriods']}), f"Dates are not range endpoints: {b['title']}"
    assert not b['readDates'] or b['last'] == max(b['readDates']), f"Last date mismatch: {b['title']}"
    assert all(not p['start'] or p['start'] <= p['end'] for p in b['readingPeriods']), f"Reversed dates: {b['title']}"
if args.csv:
    with args.csv.open(encoding='utf-8-sig', newline='') as f:
        raw = [r for r in csv.DictReader(f) if r['Title'].strip()]
    keys = Counter((norm(r['Title']), norm(r['Authors'] or 'Author not recorded')) for r in raw)
    assert keys == Counter({key(b): b['editions'] for b in library}), 'Source edition rows do not reconcile'
    source_ends = {}
    for r in raw:
        k = (norm(r['Title']), norm(r['Authors'] or 'Author not recorded'))
        source_ends.setdefault(k, set()).update(p['end'] for p in periods(r['Dates Read'], r['Last Date Read']))
    assert all(set(b['readDates']) == source_ends[key(b)] for b in library), 'Source completion date mismatch'
if args.previous:
    previous = {key(b): b['id'] for b in json.loads(args.previous.read_text()) if b['source'] == 'StoryGraph export'}
    assert all(b['id'] == previous[key(b)] for b in library if key(b) in previous), 'Stable ID changed'
done = [b for b in library if b['status'] == 'read']
print(f"Validated {len(library)} records; {sum(b['editions'] for b in library)} edition rows")
print('Statuses:', dict(Counter(b['status'] for b in library)))
print('Dated completions:', sum(len(b['readDates']) for b in done))
calendar = HERE / 'resources' / 'storygraph_calendar_daily_2026.csv'
if calendar.exists():
    with calendar.open(newline='') as f:
        days = list(csv.DictReader(f))
    assert len({d['date'] for d in days}) == len(days), 'Duplicate calendar dates'
    assert all(d['activity_state'] != 'marker_only' or (not d['pages_read'] and not d['minutes_listened']) for d in days), 'Marker-only date has an invented quantity'
    print('Calendar:', len(days), 'covered dates;', sum(int(d['pages_read'] or 0) for d in days), 'pages;', sum(int(d['minutes_listened'] or 0) for d in days), 'minutes')
