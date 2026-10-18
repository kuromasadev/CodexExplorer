import { MODES, hasCoordinates } from '../public/core.js';

export function londonDeparture(date, time) {
  // Solve the offset with Intl so a date spanning British Summer Time stays correct.
  let ms = Date.parse(`${date}T${time}:00Z`);
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(ms).map(p => [p.type, p.value]));
    const represented = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
    ms += Date.parse(`${date}T${time}:00Z`) - represented;
  }
  return ms;
}
export function validateRouteRequest(body, lookup) {
  if (!body || !Array.isArray(body.stops) || body.stops.length < 2 || body.stops.length > 20) throw new Error('Choose between 2 and 20 stops per day for Google routing.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) || !Number.isFinite(Date.parse(body.date)) || new Date(`${body.date}T12:00:00Z`).toISOString().slice(0, 10) !== body.date) throw new Error('Invalid route date.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.startTime)) throw new Error('Invalid start time.');
  for (const s of body.stops) {
    const a = lookup.get(s.id);
    if (!a) throw new Error('Unknown attraction.');
    if (!Number.isInteger(s.minutes) || s.minutes < 5 || s.minutes > 1440) throw new Error('Invalid visit duration.');
    if (!hasCoordinates(a) && !a.location.geocoding_query) throw new Error(`No routing location for ${a.name}.`);
  }
  return body;
}
function waypoint(a) {
  return hasCoordinates(a) ? { location: { latLng: { latitude: a.location.latitude, longitude: a.location.longitude } } } : { address: a.location.geocoding_query };
}
export async function calculateRoutes(body, lookup, key, { fetchImpl = fetch, now = Date.now() } = {}) {
  validateRouteRequest(body, lookup);
  const departure = londonDeparture(body.date, body.startTime);
  const modes = await Promise.all(MODES.map(async mode => {
    // Google transit is limited to 7 days back / 100 days ahead. Never substitute dates silently.
    if (mode === 'TRANSIT' && (departure < now - 7 * 86400000 || departure > now + 100 * 86400000)) {
      return { mode, totalSeconds: null, legs: [], error: 'Google transit supports 7 days back to 100 days ahead. Choose a nearer comparison date in Trip settings.' };
    }
    const legs = [];
    let cursor = departure;
    for (let i = 0; i < body.stops.length - 1; i++) {
      const from = body.stops[i], to = body.stops[i + 1];
      cursor += from.minutes * 60000;
      const request = {
        origin: waypoint(lookup.get(from.id)), destination: waypoint(lookup.get(to.id)),
        travelMode: mode, units: 'METRIC', languageCode: 'en-GB'
      };
      if (mode === 'DRIVE' && cursor > now) { request.routingPreference = 'TRAFFIC_AWARE'; request.departureTime = new Date(cursor).toISOString(); }
      if (mode === 'TRANSIT') request.departureTime = new Date(cursor).toISOString();
      try {
        const response = await fetchImpl('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST', signal: AbortSignal.timeout(20000),
          headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.warnings,routes.legs.steps.transitDetails' },
          body: JSON.stringify(request)
        });
        const data = await response.json();
        if (!response.ok) {
          const hint = response.status === 403 ? 'Check Routes API, billing, and server key restrictions.' : response.status === 429 ? 'Google quota or rate limit reached.' : 'Google could not calculate this route.';
          throw new Error(hint);
        }
        const route = data.routes?.[0];
        if (!route) throw new Error('No route found for this mode.');
        const seconds = Number.parseFloat(route.duration);
        if (!Number.isFinite(seconds)) throw new Error('Google returned an invalid duration.');
        legs.push({ from: from.id, to: to.id, seconds, meters: route.distanceMeters,
          warnings: route.warnings || [],
          transit: (route.legs || []).flatMap(l => (l.steps || []).filter(s => s.transitDetails).map(s => ({
            line: s.transitDetails.transitLine?.nameShort || s.transitDetails.transitLine?.name,
            departureStop: s.transitDetails.stopDetails?.departureStop?.name,
            arrivalStop: s.transitDetails.stopDetails?.arrivalStop?.name
          })))
        });
        cursor += seconds * 1000;
      } catch (error) {
        const message = ['TimeoutError', 'AbortError'].includes(error.name) ? 'Google route request timed out. Try again.' : error.message === 'fetch failed' ? 'Google could not be reached. Check the server connection.' : error.message;
        return { mode, totalSeconds: null, legs, error: message };
      }
    }
    return { mode, totalSeconds: legs.reduce((sum, l) => sum + l.seconds, 0), legs, error: null };
  }));
  return { source: 'google', date: body.date, calculatedAt: new Date(now).toISOString(), modes,
    note: 'Between selected stops only. Uber / drive is driving time, excluding pickup waits and fares. Future traffic and timetables are predictions.' };
}
