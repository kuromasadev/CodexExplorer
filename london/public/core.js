export const MODES = ['WALK', 'DRIVE', 'TRANSIT'];
export const MODE_LABELS = { WALK: 'Walk', DRIVE: 'Uber / drive', TRANSIT: 'Transit' };
export function geography(a) {
  if (a.trip_scope === 'ireland') return 'Ireland';
  if (a.trip_scope === 'scotland') return 'Scotland';
  if (/oxford|chinnor|cholsey/i.test(a.region)) return 'Oxford & Oxfordshire';
  if (/windsor|ascot/i.test(a.region)) return 'Windsor & Ascot';
  if (/london/i.test(a.region)) return 'London';
  return 'England day trips';
}
export function durationFor(a) {
  if (/studio tour|castle|palace|railway/.test(a.category)) return 180;
  if (/theatre|football event|music event/.test(a.category)) return 150;
  if (/restaurant|afternoon tea|dining|fish and chips/.test(a.category)) return 90;
  return 60;
}
export function initialState(data) {
  const start = data.travel_dates?.departure || '2027-10-09';
  return { version: 1, start, selected: 0, days: Array.from({ length: 10 }, (_, i) => ({
    name: i === 0 ? 'Departure day' : i === 1 ? 'Hello, London' : '', startTime: '09:00', stops: []
  })), bookings: {}, edits: {} };
}
export function dayDate(start, index) {
  const d = new Date(`${start}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + index);
  return d.toISOString().slice(0, 10);
}
export function moveStop(state, id, to, index, minutes = 60) {
  if (!Number.isInteger(to) || !state.days[to]) return false;
  let stop = { id, minutes };
  let from = -1, oldIndex = -1;
  for (let d = 0; d < state.days.length; d++) {
    const i = state.days[d].stops.findIndex(s => s.id === id);
    if (i >= 0) { from = d; oldIndex = i; stop = state.days[d].stops.splice(i, 1)[0]; break; }
  }
  let target = Number.isInteger(index) ? index : state.days[to].stops.length;
  if (from === to && oldIndex < target) target--;
  state.days[to].stops.splice(Math.max(0, target), 0, stop);
  return true;
}
export function kmBetween(a, b) {
  const rad = x => x * Math.PI / 180;
  const p = rad(b.latitude - a.latitude), q = rad(b.longitude - a.longitude);
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin(p / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(q / 2) ** 2)));
}
export function hasCoordinates(a) {
  return Number.isFinite(a?.location?.latitude) && Number.isFinite(a?.location?.longitude);
}
export function estimates(stops, lookup) {
  const legs = stops.slice(1).map((s, i) => {
    const from = lookup.get(stops[i].id), to = lookup.get(s.id);
    const km = hasCoordinates(from) && hasCoordinates(to) ? kmBetween(from.location, to.location) : null;
    return { from: from.id, to: to.id, km, seconds: km === null ? null : {
      WALK: Math.max(60, Math.round(km * 1.3 / 4.5 * 3600)),
      DRIVE: Math.max(180, Math.round((km * 1.4 / 22 + 0.08) * 3600)),
      TRANSIT: Math.max(180, Math.round((km * 1.35 / 25 + 0.15) * 3600))
    }};
  });
  return { source: 'estimate', legs, totals: Object.fromEntries(MODES.map(mode => [mode,
    legs.some(l => !l.seconds) ? null : legs.reduce((sum, l) => sum + l.seconds[mode], 0)
  ])) };
}
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'Unavailable';
  const m = Math.round(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`;
}
export function matches(a, filters, state) {
  const edit = state.edits[a.id] || {};
  if ((a.planning_status === 'excluded' || a.priority === 'excluded' || a.trip_scope === 'ireland' || a.trip_scope === 'scotland') && !filters.excluded) return false;
  if (filters.search && !`${a.name} ${a.category} ${a.region} ${a.description} ${a.access.nearest_transit}`.toLowerCase().includes(filters.search.toLowerCase())) return false;
  if (filters.source && !(a.source_tags || []).includes(filters.source)) return false;
  if (filters.priority && (edit.priority || a.priority) !== filters.priority) return false;
  if (filters.time && a.best_time !== filters.time) return false;
  if (filters.reservation === 'YES' && a.reservation_needed !== 'YES') return false;
  if (filters.reservation === 'NO' && a.reservation_needed !== 'NO') return false;
  if (filters.reservation === 'booked' && state.bookings[a.id] !== 'booked') return false;
  if (filters.reservation === 'needed' && !(a.reservation_needed === 'YES' && state.bookings[a.id] !== 'booked')) return false;
  if (filters.access === 'near' && a.access.near_transit !== 'YES') return false;
  if (filters.access && filters.access !== 'near' && !a.access.modes.includes(filters.access)) return false;
  if (filters.geo && geography(a) !== filters.geo) return false;
  if (filters.duration && durationFor(a) > Number(filters.duration)) return false;
  if (filters.unscheduled && state.days.some(d => d.stops.some(s => s.id === a.id))) return false;
  return true;
}
export function validateState(value, ids) {
  if (!value || value.version !== 1 || !Array.isArray(value.days) || value.days.length !== 10) throw new Error('Choose a London planner export with exactly ten days.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.start) || !Number.isFinite(Date.parse(value.start)) || dayDate(value.start, 0) !== value.start) throw new Error('Invalid trip start date.');
  const seen = new Set();
  const days = value.days.map(d => {
    if (!d || !Array.isArray(d.stops) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.startTime)) throw new Error('Invalid day or start time.');
    return { name: String(d.name || '').slice(0, 100), startTime: d.startTime, stops: d.stops.map(s => {
      if (!s || !ids.has(s.id) || seen.has(s.id)) throw new Error('Unknown or duplicate activity in this itinerary.');
      if (!Number.isInteger(s.minutes) || s.minutes < 5 || s.minutes > 1440) throw new Error('Visit duration must be 5–1,440 minutes.');
      seen.add(s.id); return { id: s.id, minutes: s.minutes };
    }) };
  });
  const bookings = {}, edits = {};
  for (const [id, status] of Object.entries(value.bookings || {})) if (ids.has(id) && ['booked', 'unbooked', 'held'].includes(status)) bookings[id] = status;
  for (const [id, edit] of Object.entries(value.edits || {})) if (ids.has(id) && ['high', 'medium', 'optional', 'bonus', 'excluded', 'planned'].includes(edit?.priority)) edits[id] = { priority: edit.priority };
  return { version: 1, start: value.start, selected: Number.isInteger(value.selected) && value.selected >= 0 && value.selected < 10 ? value.selected : 0, days, bookings, edits };
}
