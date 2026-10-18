import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRoutes, londonDeparture, validateRouteRequest } from '../lib/routing.mjs';
const lookup = new Map(['a', 'b', 'c'].map((id, i) => [id, { id, name: id, location: { latitude: 51.51 + i / 100, longitude: -.12 } }]));
const request = { date: '2026-10-20', startTime: '09:00', stops: [{ id: 'a', minutes: 60 }, { id: 'b', minutes: 30 }, { id: 'c', minutes: 45 }] };
const now = Date.parse('2026-10-18T12:00:00Z');
const mockResponse = seconds => ({ ok: true, json: async () => ({ routes: [{ duration: `${seconds}s`, distanceMeters: 1000, warnings: ['Example warning'], legs: [{ steps: [{ transitDetails: { transitLine: { nameShort: 'Northern' }, stopDetails: { departureStop: { name: 'A' }, arrivalStop: { name: 'B' } } } }] }] }] }) });

test('London departure honors winter and summer time', () => {
  assert.equal(new Date(londonDeparture('2026-10-20', '09:00')).toISOString(), '2026-10-20T08:00:00.000Z');
  assert.equal(new Date(londonDeparture('2026-12-20', '09:00')).toISOString(), '2026-12-20T09:00:00.000Z');
});
test('route validation rejects unsafe or excessive request inputs', () => {
  assert.throws(() => validateRouteRequest({ ...request, date: '2026-02-30' }, lookup), /date/);
  assert.throws(() => validateRouteRequest({ ...request, startTime: '25:00' }, lookup), /time/);
  assert.throws(() => validateRouteRequest({ ...request, stops: Array(21).fill(request.stops[0]) }, lookup), /20/);
  assert.throws(() => validateRouteRequest({ ...request, stops: [{ id: 'not-known', minutes: 60 }, request.stops[1]] }, lookup), /Unknown/);
});
test('three modes sum consecutive legs and advance transit times after each visit', async () => {
  const calls = [];
  const result = await calculateRoutes(request, lookup, 'test-key', { now, fetchImpl: async (url, options) => { calls.push({ url, headers: options.headers, ...JSON.parse(options.body) }); return mockResponse(600); } });
  assert.equal(calls.length, 6);
  assert(result.modes.every(m => m.totalSeconds === 1200));
  assert.equal(calls[0].headers['X-Goog-Api-Key'], 'test-key');
  assert(!JSON.stringify(result).includes('test-key'));
  const transit = calls.filter(c => c.travelMode === 'TRANSIT');
  assert.equal(transit[0].departureTime, '2026-10-20T09:00:00.000Z');
  assert.equal(transit[1].departureTime, '2026-10-20T09:40:00.000Z');
  assert.equal(result.modes[2].legs[0].transit[0].line, 'Northern');
});
test('future transit is unavailable without silently substituting a date', async () => {
  const calls = [];
  const result = await calculateRoutes({ ...request, date: '2027-10-10' }, lookup, 'test-key', { now, fetchImpl: async (_, options) => { calls.push(JSON.parse(options.body)); return mockResponse(300); } });
  assert.equal(calls.length, 4);
  assert(calls.every(c => c.travelMode !== 'TRANSIT'));
  const transit = result.modes.find(m => m.mode === 'TRANSIT');
  assert.equal(transit.totalSeconds, null);
  assert.match(transit.error, /100 days/);
  assert.equal(result.date, '2027-10-10');
});
test('failed leg cannot produce a complete total and does not discard successful modes', async () => {
  let transitCalls = 0;
  const result = await calculateRoutes(request, lookup, 'test-key', { now, fetchImpl: async (_, options) => {
    const body = JSON.parse(options.body);
    if (body.travelMode === 'TRANSIT' && ++transitCalls === 2) return { ok: true, json: async () => ({ routes: [] }) };
    return mockResponse(300);
  } });
  assert.equal(result.modes.find(m => m.mode === 'TRANSIT').totalSeconds, null);
  assert.equal(result.modes.find(m => m.mode === 'TRANSIT').legs.length, 1);
  assert.equal(result.modes.find(m => m.mode === 'WALK').totalSeconds, 600);
});
test('Google access errors are actionable and do not expose upstream credential data', async () => {
  const result = await calculateRoutes(request, lookup, 'test-key', { now, fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'secret upstream body' } }) }) });
  assert(result.modes.every(m => m.totalSeconds === null));
  assert.match(result.modes[0].error, /billing/);
  assert(!JSON.stringify(result).includes('secret upstream body'));
});
