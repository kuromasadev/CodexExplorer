import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { areaFor, itineraryLegs, compareBases } from '../public/lodging.js';
import { initialState, dayDate, moveStop, matches, estimates, validateState, geography } from '../public/core.js';
const data = JSON.parse(await readFile(new URL('../public/data/attractions.json', import.meta.url)));
const lookup = new Map(data.attractions.map(a => [a.id, a]));
const ids = new Set(lookup.keys());

test('source is preserved, exclusions respected, ten days include departure', () => {
  assert.equal(data.attractions.length, data.summary.total_entries);
  assert(data.attractions.length >= 93);
  assert.equal(ids.size, data.attractions.length);
  const state = initialState(data);
  assert.equal(state.days.length, 10);
  assert.equal(dayDate(state.start, 9), '2027-10-18');
  const shown = data.attractions.filter(a => matches(a, {}, state));
  assert(shown.every(a => a.planning_status !== 'excluded'));
  assert(shown.every(a => a.trip_scope !== 'ireland'));
  assert.equal(data.attractions.filter(a => matches(a, { excluded: true }, state)).length, data.attractions.length);
});

test('combined filters use actual source and manual booking / priority', () => {
  const state = initialState(data), a = lookup.get('covent-garden');
  assert(matches(a, { priority: 'high', time: 'PM', access: 'TUBE', reservation: 'NO', geo: 'London' }, state));
  assert(!matches(a, { priority: 'medium' }, state));
  state.edits[a.id] = { priority: 'medium' };
  assert(matches(a, { priority: 'medium' }, state));
  assert(!matches(a, { time: 'AM' }, state));
  state.bookings[a.id] = 'booked';
  assert(matches(a, { reservation: 'booked' }, state));
  assert(matches(a, { access: 'near', search: 'Covent Garden' }, state));
  assert.equal(geography(lookup.get('windsor-castle')), 'Windsor & Ascot');
  moveStop(state, a.id, 1);
  assert(!matches(a, { unscheduled: true }, state));
});

test('drag reorders in both directions, moves across days, preserves minutes and avoids duplicates', () => {
  const state = initialState(data);
  ['covent-garden', 'soho', 'cecil-court'].forEach(id => moveStop(state, id, 0));
  moveStop(state, 'covent-garden', 0, 3);
  assert.deepEqual(state.days[0].stops.map(s => s.id), ['soho', 'cecil-court', 'covent-garden']);
  moveStop(state, 'covent-garden', 0, 0);
  assert.equal(state.days[0].stops[0].id, 'covent-garden');
  state.days[0].stops[0].minutes = 95;
  moveStop(state, 'covent-garden', 4);
  moveStop(state, 'covent-garden', 4);
  assert.equal(state.days[4].stops.length, 1);
  assert.equal(state.days[4].stops[0].minutes, 95);
  assert.equal(state.days[0].stops.length, 2);
  assert.equal(moveStop(state, 'soho', -1), false);
});

test('missing coordinates produce unavailable estimates without connecting across missing stops', () => {
  const source = new Map([
    ['a', { id: 'a', location: { latitude: 51.51, longitude: -.12 } }],
    ['b', { id: 'b', location: { latitude: null, longitude: null } }],
    ['c', { id: 'c', location: { latitude: 51.52, longitude: -.13 } }]
  ]);
  const partial = estimates([{ id: 'a' }, { id: 'b' }, { id: 'c' }], source);
  assert.equal(partial.legs.length, 2);
  assert.equal(partial.totals.WALK, null);
  assert.equal(partial.totals.TRANSIT, null);
  const available = estimates([{ id: 'a' }, { id: 'c' }], source);
  assert(available.totals.WALK > 0);
});

test('imports round-trip user edits and reject corrupt, duplicate or unknown stops', () => {
  const state = initialState(data);
  moveStop(state, 'soho', 3, undefined, 90);
  state.bookings.soho = 'booked'; state.edits.soho = { priority: 'medium' };
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(state)), ids), state);
  const corrupt = structuredClone(state); corrupt.days[2].stops = [{ id: 'unknown', minutes: 60 }];
  assert.throws(() => validateState(corrupt, ids), /Unknown/);
  corrupt.days[2].stops = [{ id: 'soho', minutes: 60 }];
  assert.throws(() => validateState(corrupt, ids), /duplicate/);
  assert.throws(() => validateState({ ...state, start: '2027-02-30' }, ids), /date/);
  const duration = structuredClone(state); duration.days[3].stops[0].minutes = -10;
  assert.throws(() => validateState(duration, ids), /duration/);
  assert.throws(() => validateState({ ...state, days: [] }, ids), /ten days/);
});


test('all saved Google Maps places are present and deduplicated', () => {
  const saved = data.attractions.filter(a => (a.source_tags || []).includes('google_maps'));
  assert.equal(saved.length, 14);assert.equal(new Set(saved.map(a=>a.id)).size,14);
  assert(matches(lookup.get('leadenhall-market'), {source:'google_maps'}, initialState(data)));
  assert.equal(data.summary.google_maps_entries,14);
});
test('lodging areas rank by selected local legs and rail gateways', () => {
  const state=initialState(data);
  moveStop(state,'warner-bros-studio-tour-london',1);
  moveStop(state,'oxford-bodleian-library',2);
  assert.deepEqual(itineraryLegs(state,lookup).legs,['euston','euston','paddington','paddington']);
  assert.equal(areaFor(lookup.get('north-yorkshire-moors-railway')),'kingsrail');
  assert.equal(areaFor(lookup.get('heathrow-airport')),null);
  const ranked=compareBases(['westend','north','royal','spurs','euston','paddington','kingsrail'].flatMap(x=>[x,x]));
  assert.equal(ranked[0].id,'kingscross');assert(ranked.every((x,i)=>i===0||x.total>=ranked[i-1].total));
  assert.deepEqual(compareBases([]),[]);
});

test('December 26 shortlist is separately searchable and preserves previous exclusions', async () => {
  const state = initialState(data), source = 'dec_26_shortlist';
  const tagged = data.attractions.filter(a => a.source_tags?.includes(source));
  assert.equal(tagged.length, 40);
  assert.equal(tagged.length, data.summary.dec_26_shortlist_entries);
  assert.equal(data.attractions.filter(a => matches(a, { source }, state)).length, 39);
  assert.equal(data.attractions.filter(a => matches(a, { source, excluded: true }, state)).length, 40);
  assert.equal(lookup.get('cotswolds-villages').planning_status, 'excluded');
  assert(!matches(lookup.get('cotswolds-villages'), { source }, state));
  assert(matches(lookup.get('ceremony-of-the-keys'), { source }, state));
  assert(matches(lookup.get('kielder-observatory'), { source }, state));
  assert(matches(lookup.get('cambridge-punting'), { source, search: 'Punting' }, state));
  assert(matches(lookup.get('postal-museum-mail-rail'), { source, geo: 'London' }, state));
  assert.equal(lookup.get('halloween-castle-trails').planning_status, 'schedule_dependent');
  assert.equal(lookup.get('halloween-castle-trails').location.latitude, null);
  assert.equal(lookup.get('halloween-castle-trails').location.longitude, null);
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert(html.includes('<option value="dec_26_shortlist">December 26 shortlist</option>'));
  moveStop(state, 'cambridge-punting', 3, undefined, 90);
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(state)), ids), state);
});
