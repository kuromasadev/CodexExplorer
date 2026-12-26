import { MODES, MODE_LABELS, geography, durationFor, initialState, dayDate, moveStop, hasCoordinates, estimates, formatTime, matches, validateState } from './core.js';

import { areas, itineraryLegs, compareBases } from './lodging.js';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const key = 'little-journeys-london-v1';
const safeLink = value => { try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) ? esc(u.href) : '#'; } catch { return '#'; } };
const dateLabel = (date, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(`${date}T12:00:00Z`));
let data, state, lookup, map, markers, lines, config = { googleConfigured: false }, filtered = [], mapArea = false, boardView = false;
let routes = new Map(), loading = false, toastTimer, comparisonDate = '', dragId = null;
const filterNames = ['priority', 'source', 'time', 'reservation', 'access', 'geo', 'duration', 'unscheduled', 'excluded'];

function toast(message) {
  $('toast').textContent = message; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4200);
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); $('save-status').textContent = 'Saved on this device'; $('save-status').classList.remove('storage-warning'); }
  catch { $('save-status').textContent = 'Not saved — export a backup'; $('save-status').classList.add('storage-warning'); toast('Browser storage is unavailable. Export your itinerary to keep a backup.'); }
}
function filters() {
  return Object.fromEntries([['search', $('search').value.trim()], ...filterNames.map(name => [name, ['excluded', 'unscheduled'].includes(name) ? $(`filter-${name}`).checked : $(`filter-${name}`).value])]);
}
function scheduledDay(id) { return state.days.findIndex(d => d.stops.some(s => s.id === id)); }
function dateFor(index = state.selected) { return dayDate(state.start, index); }
function routeSignature() {
  const day = state.days[state.selected];
  return JSON.stringify({ stops: day.stops, date: comparisonDate || dateFor(), startTime: day.startTime });
}
function addPlace(id, day = state.selected, index) {
  const a = lookup.get(id); if (!a) return;
  const oldDay = scheduledDay(id);
  moveStop(state, id, day, index, durationFor(a));
  routes.clear(); save(); render();
  toast(`${a.name} ${oldDay >= 0 ? 'moved' : 'added'} to day ${day + 1}`);
}
function selectDay(index, focus = false) {
  state.selected = index; save(); render();
  if (focus) fitDay();
}
function renderDays() {
  $('date-range').textContent = `${dateLabel(state.start, { day: 'numeric', month: 'short' })} – ${dateLabel(dateFor(9), { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('day-tabs').innerHTML = state.days.map((day, i) => `<button class="day-tab ${i === state.selected ? 'active' : ''}" role="tab" aria-selected="${i === state.selected}" data-select-day="${i}" data-drop-day="${i}" title="${esc(day.name || `Day ${i + 1}`)}"><small>DAY ${String(i + 1).padStart(2, '0')}</small><strong>${dateLabel(dateFor(i), { weekday: 'short', day: 'numeric' })}</strong><span class="day-count">${day.stops.length ? `${day.stops.length} place${day.stops.length === 1 ? '' : 's'}` : 'A fresh page'}</span></button>`).join('');
}
function renderPlaces() {
  const f = filters();
  filtered = data.attractions.filter(a => matches(a, f, state)).filter(a => !mapArea || (map && hasCoordinates(a) && map.getBounds().contains([a.location.latitude, a.location.longitude])));
  $('directory-total').textContent = `${data.attractions.length} places in your directory`;
  $('result-count').textContent = filtered.length;
  const active = Object.entries(f).filter(([, v]) => Boolean(v)).length + Number(mapArea);
  const missing = filtered.filter(a => !hasCoordinates(a)).length;
  $('active-filter-note').hidden = !active && !missing;
  $('active-filter-note').textContent = [active ? `${active} filter${active === 1 ? '' : 's'} active` : '', missing ? `${missing} place${missing === 1 ? '' : 's'} with location TBA; listed without pins` : ''].filter(Boolean).join(' · ');
  document.querySelectorAll('[data-quick]').forEach(b => b.classList.toggle('active', b.dataset.quick === 'high' ? f.priority === 'high' : b.dataset.quick === 'near' ? f.access === 'near' : f.geo === 'London'));
  $('place-list').innerHTML = filtered.length ? filtered.map(a => {
    const scheduled = scheduledDay(a.id), priority = state.edits[a.id]?.priority || a.priority;
    return `<article class="place-card" draggable="true" data-drag-id="${esc(a.id)}"><div class="place-topline"><span class="category-label" title="${esc(a.category)}">${esc(a.category)}</span><span class="priority ${esc(priority)}">${priority === 'high' ? '✦' : '·'} ${esc(priority)}</span></div><div class="place-name-row"><button class="place-name" data-details="${esc(a.id)}">${esc(a.name)}</button><button class="add-place ${scheduled >= 0 ? 'scheduled' : ''}" data-add="${esc(a.id)}" aria-label="${scheduled >= 0 ? 'Move' : 'Add'} ${esc(a.name)} to selected day" title="${scheduled >= 0 ? `Scheduled on day ${scheduled + 1}. Click to move to selected day.` : 'Add to selected day'}">${scheduled >= 0 ? `D${scheduled + 1} ↗` : '+'}</button></div><p class="place-region">${esc(a.region)}</p><div class="place-info"><span>◷ ${a.best_time === 'AM' ? 'Morning' : a.best_time === 'PM' ? 'Afternoon / evening' : 'All day'}</span><span class="${state.bookings[a.id] === 'booked' ? 'booked' : a.reservation_needed === 'YES' ? 'booking-needed' : ''}">${state.bookings[a.id] === 'booked' ? '✓ Booked' : a.reservation_needed === 'YES' ? '◇ Book ahead' : 'Walk-in'}</span></div></article>`;
  }).join('') : '<div class="empty-results">No places match these filters.<br><button class="text-button" data-reset-filters>Reset filters</button></div>';
}
function renderItinerary() {
  const day = state.days[state.selected];
  $('selected-day-label').textContent = `DAY ${String(state.selected + 1).padStart(2, '0')} · ${dateLabel(dateFor(), { weekday: 'long', day: 'numeric', month: 'short' }).toUpperCase()}`;
  $('selected-day-name').textContent = day.name || `Your day ${state.selected + 1}`;
  const minutes = day.stops.reduce((s, a) => s + a.minutes, 0);
  $('day-stats').textContent = `${day.stops.length} places · ${formatTime(minutes * 60)} visiting`;
  $('start-time').textContent = `Start ${day.startTime}`;
  $('day-stops').dataset.dropDay = state.selected;
  $('day-stops').innerHTML = day.stops.length ? day.stops.map((stop, i) => {
    const a = lookup.get(stop.id);
    return `<article class="stop-card" draggable="true" data-drag-id="${esc(a.id)}" data-stop-index="${i}" data-drop-day="${state.selected}"><div class="stop-heading"><span class="stop-number">${i + 1}</span><div class="stop-title"><button data-details="${esc(a.id)}">${esc(a.name)}</button><small>${esc(a.region)}${!hasCoordinates(a) ? ' · Location TBA' : ''}</small></div><button class="stop-remove" data-remove="${esc(a.id)}" aria-label="Remove ${esc(a.name)}">×</button></div><div class="stop-controls"><label><input type="number" min="5" max="1440" step="5" value="${stop.minutes}" data-duration="${esc(a.id)}" aria-label="Visit duration for ${esc(a.name)}">min</label><select class="stop-move" data-move="${esc(a.id)}" aria-label="Move ${esc(a.name)} to another day"><option value="">Move to…</option>${state.days.map((_, j) => j !== state.selected ? `<option value="${j}">Day ${j + 1}</option>` : '').join('')}</select><span class="reorder"><button data-reorder="${i}" data-direction="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(a.name)} earlier">↑</button><button data-reorder="${i}" data-direction="1" ${i === day.stops.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(a.name)} later">↓</button></span></div>${a.reservation_needed === 'YES' ? `<div class="stop-booking"><button data-booking="${esc(a.id)}">${state.bookings[a.id] === 'booked' ? '✓ Booked · change' : state.bookings[a.id] === 'held' ? '◇ On hold · change' : '◇ Booking recommended · mark booked'}</button></div>` : ''}</article>`;
  }).join('') + '<div class="drop-add">+ Drop another place here</div>' : '<div class="empty-day"><span class="empty-art" aria-hidden="true">♧</span><h3>A little room<br>for adventure.</h3><p>Drag places from your collection, or use + to add them to this day.</p><button class="button" data-starter>Add a Covent Garden afternoon ↗</button></div>';
}
function renderBoard() {
  $('board').innerHTML = state.days.map((day, i) => `<section class="board-day" data-drop-day="${i}"><small>DAY ${i + 1} · ${dateLabel(dateFor(i), { weekday: 'short', day: 'numeric', month: 'short' })}</small><button data-select-day="${i}">${esc(day.name || `Your day ${i + 1}`)} ↗</button>${day.stops.length ? day.stops.map((s, j) => `<div class="board-stop" draggable="true" data-drag-id="${esc(s.id)}" data-drop-day="${i}" data-stop-index="${j}">${j + 1}. ${esc(lookup.get(s.id).name)}</div>`).join('') : '<div class="board-empty">Drop a place here</div>'}</section>`).join('');
}
function directionUrl(from, to, mode) {
  const location = a => hasCoordinates(a) ? `${a.location.latitude},${a.location.longitude}` : a.location.geocoding_query;
  const params = new URLSearchParams({ api: '1', origin: location(from), destination: location(to), travelmode: { WALK: 'walking', DRIVE: 'driving', TRANSIT: 'transit' }[mode] });
  return `https://www.google.com/maps/dir/?${params}`;
}
function renderTravel() {
  const stops = state.days[state.selected].stops, rough = estimates(stops, lookup), result = routes.get(routeSignature());
  const active = stops.length > 1;
  $('route-badge').textContent = result ? 'Google Maps' : 'Planning estimates';
  $('route-badge').classList.toggle('google', Boolean(result));
  $('travel-totals').innerHTML = MODES.map((mode, i) => {
    const value = result ? result.modes.find(m => m.mode === mode)?.totalSeconds : rough.totals[mode];
    return `<div class="travel-total"><span class="travel-icon" aria-hidden="true">${['♧', '◇', '▤'][i]}</span><strong class="${active && value === null ? 'unavailable' : ''}">${active ? formatTime(value) : '—'}</strong><span>${MODE_LABELS[mode]}</span><small>${result ? 'Google Maps' : 'Rough estimate'}</small></div>`;
  }).join('');
  $('route-note').textContent = !active ? 'Add at least two places to compare travel between stops.' : result ? `Google Maps · ${dateLabel(result.date, { day: 'numeric', month: 'short', year: 'numeric' })} · Between stops only. Driving excludes Uber pickup wait and fares.` : 'Rough distance / speed estimates, not routed journeys. Transit uses a generic speed + transfer allowance. Excludes hotel travel, pickup waits and fares.';
  $('calculate-routes').disabled = !active || loading;
  $('calculate-routes').textContent = loading ? 'Comparing routes…' : 'Compare with Google Maps ↗';
  $('leg-details').innerHTML = !active ? '<p class="route-note">Choose two or more stops first.</p>' : rough.legs.map((leg, i) => {
    const from = lookup.get(leg.from), to = lookup.get(leg.to);
    return `<div class="leg-detail"><strong>${i + 1}. ${esc(from.name)} → ${esc(to.name)}</strong>${MODES.map(mode => {
      const liveMode = result?.modes.find(m => m.mode === mode);
      const liveLeg = liveMode?.legs.find(l => l.from === leg.from && l.to === leg.to);
      const value = result ? liveLeg?.seconds ?? null : leg.seconds?.[mode] ?? null;
      return `<div>${MODE_LABELS[mode]}: ${formatTime(value)}${!result ? ' (rough)' : ''}${liveLeg?.transit?.length ? ` · ${liveLeg.transit.map(t => esc(t.line)).join(', ')}` : ''}</div>`;
    }).join('')}<div>${MODES.map(mode => `<a href="${esc(directionUrl(from, to, mode))}" target="_blank" rel="noopener noreferrer">${MODE_LABELS[mode]} ↗</a>`).join('')}</div>${result ? result.modes.flatMap(m => m.legs.filter(l => l.from === leg.from && l.to === leg.to).flatMap(l => l.warnings || [])).map(w => `<p class="route-error">${esc(w)}</p>`).join('') : ''}</div>`;
  }).join('') + (result ? result.modes.filter(m => m.error).map(m => `<p class="route-error">${MODE_LABELS[m.mode]}: ${esc(m.error)}</p>`).join('') : '');
  if (result?.modes.some(m => m.error)) $('leg-details').hidden = false;
}
function initMap() {
  if (!window.L) { $('map-fallback').hidden = false; $('area-filter').disabled = true; $('fit-map').disabled = true; return; }
  map = L.map('map', { zoomControl: false, scrollWheelZoom: true }).setView([51.510, -0.119], 13);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  let loaded = false, errors = 0;
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  tiles.on('tileload', () => { loaded = true; $('map-fallback').hidden = true; });
  tiles.on('tileerror', () => { if (++errors > 5 && !loaded) $('map-fallback').hidden = false; });
  markers = L.layerGroup().addTo(map); lines = L.layerGroup().addTo(map);
  map.on('moveend', () => { if (mapArea) { renderPlaces(); renderMarkers(); } });
  new ResizeObserver(() => map.invalidateSize()).observe($('map'));
}
function renderMarkers() {
  if (!map) return;
  markers.clearLayers(); lines.clearLayers();
  const stops = state.days[state.selected].stops;
  const all = new Map(filtered.map(a => [a.id, a]));
  stops.forEach(s => all.set(s.id, lookup.get(s.id)));
  for (const a of all.values()) {
    if (!hasCoordinates(a)) continue;
    const index = stops.findIndex(s => s.id === a.id);
    const marker = L.marker([a.location.latitude, a.location.longitude], { title: a.name, icon: L.divIcon({ className: '', iconSize: [27, 27], iconAnchor: [14, 27], html: `<div class="map-marker ${index >= 0 ? 'selected' : ''}"><span>${index >= 0 ? index + 1 : '·'}</span></div>` }), zIndexOffset: index >= 0 ? 500 : 0 }).addTo(markers);
    const div = document.createElement('div');
    div.innerHTML = `<h3>${esc(a.name)}</h3><p>${esc(a.region)} · ${esc(a.best_time)}<br>Approximate directory location</p><button class="button" data-details="${esc(a.id)}">Details</button> <button class="button primary" data-add="${esc(a.id)}">${index >= 0 ? 'In this day ✓' : `+ Day ${state.selected + 1}`}</button>`;
    marker.bindPopup(div);
  }
  for (let i = 1; i < stops.length; i++) {
    const a = lookup.get(stops[i - 1].id), b = lookup.get(stops[i].id);
    if (hasCoordinates(a) && hasCoordinates(b)) L.polyline([[a.location.latitude, a.location.longitude], [b.location.latitude, b.location.longitude]], { color: '#526a46', weight: 2, opacity: .65, dashArray: '5 7', interactive: false }).addTo(lines);
  }
}
function fitPoints(items) {
  const points = items.filter(hasCoordinates).map(a => [a.location.latitude, a.location.longitude]);
  if (map && points.length) map.fitBounds(L.latLngBounds(points), { padding: [38, 38], maxZoom: 15 });
}
function fitDay() { fitPoints(state.days[state.selected].stops.map(s => lookup.get(s.id))); }
function render() { renderDays(); renderPlaces(); renderItinerary(); renderBoard(); renderTravel(); renderMarkers(); }
function modal(html) { $('modal-body').innerHTML = html; if (!$('modal').open) $('modal').showModal(); }
function showDetails(id) {
  const a = lookup.get(id); if (!a) return;
  const priority = state.edits[id]?.priority || a.priority;
  const locationLink = `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: a.location.geocoding_query || a.name })}`;
  modal(`<p class="eyebrow">${esc(a.category)} · ${esc(geography(a))}</p><h2 class="modal-title">${esc(a.name)}</h2><p class="modal-copy">${esc(a.description || 'One of the possibilities from your England anniversary directory.')}</p>${a.source_tags?.length ? `<p class="source-label">Source: ${a.source_tags.map(s=>esc(({google_maps:'Google Maps saved list',friend_recommendation:'Friend recommendation',prior_trip_discussion:'Earlier trip discussion',dec_26_shortlist:'December 26 shortlist'})[s] || s)).join(' · ')}</p>` : ''}<div class="detail-grid"><label>Best visit time<strong>${a.best_time === 'AM' ? 'Morning' : a.best_time === 'PM' ? 'Afternoon / evening' : 'All day'}</strong></label><label>Transit proximity<strong>${a.access.near_transit === 'YES' ? 'Within ~20 min walking' : a.access.near_transit === 'NO' ? 'Not near transit' : 'Unknown — verify'}</strong></label><label>Priority<select id="detail-priority">${['high', 'medium', 'optional', 'bonus', 'planned', 'excluded'].map(p => `<option value="${p}" ${p === priority ? 'selected' : ''}>${p}</option>`).join('')}</select></label><label>Reservation status<select id="detail-booking">${[['unbooked', 'Not booked'], ['held', 'On hold'], ['booked', 'Booked']].map(([v, t]) => `<option value="${v}" ${(state.bookings[id] || 'unbooked') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><div class="modal-copy"><strong>${esc(a.access.nearest_transit || 'Nearest transit unknown')}</strong><br>${a.access.walk_minutes_estimate == null ? 'Walk time unknown' : `~${esc(a.access.walk_minutes_estimate)} min walk from the listed stop`} · ${esc(a.access.modes.join(' / '))}<p>${esc(a.reservation_guidance)}</p></div><div class="modal-callout">${!hasCoordinates(a) ? 'Location is not confirmed; no map pin is shown. ' : 'Coordinates and transit walk times are approximate. '}${a.planning_status === 'excluded' ? 'This option is excluded in your source directory. ' : ''}Default visit allowance: ${formatTime(durationFor(a) * 60)} (a planning assumption, editable after adding). Transportation filters describe access modes, not verified step-free access.</div><div class="modal-actions"><button class="button primary" id="detail-add">+ Add to day ${state.selected + 1}</button><a class="button" href="${esc(locationLink)}" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>${a.official_or_reference_url ? `<a class="button" href="${safeLink(a.official_or_reference_url)}" target="_blank" rel="noopener noreferrer">Website ↗</a>` : ''}</div>`);
  $('detail-priority').onchange = e => { state.edits[id] = { priority: e.target.value }; save(); renderPlaces(); };
  $('detail-booking').onchange = e => { state.bookings[id] = e.target.value; save(); render(); };
  $('detail-add').onclick = () => { addPlace(id); $('modal').close(); fitDay(); };
}
function showLodging() {
  const planned = itineraryLegs(state, lookup);
  const defaultAreas = ['westend','north','royal','spurs','euston','paddington','kingsrail'];
  let mode = planned.legs.length ? 'itinerary' : 'areas';
  modal(`<p class="eyebrow">YOUR HOTEL BASE</p><h2 class="modal-title">Where should we stay?</h2><p class="modal-copy">Compare central locations for one hotel base, based on your scheduled first and last stops or the sightseeing areas you choose. Look within a short walk of the named station.</p><div class="lodging-switch"><label><input type="radio" name="lodging-mode" value="itinerary" ${mode==='itinerary'?'checked':''} ${planned.legs.length?'':'disabled'}> Use scheduled days (${planned.legs.length} local legs)</label><label><input type="radio" name="lodging-mode" value="areas" ${mode==='areas'?'checked':''}> Choose areas</label></div><div id="lodging-area-list" class="lodging-area-list">${areas.map(a=>`<label><input type="checkbox" value="${a.id}" ${defaultAreas.includes(a.id)?'checked':''}><span><strong>${esc(a.name)}</strong><small>${esc(a.note)}</small></span></label>`).join('')}</div><div id="lodging-results"></div><div class="modal-callout">Estimated local access only, using illustrative one-way travel allowances between neighborhood centers and gateways. Not live Google transit, fares, hotel availability, or forecasts. Rail journeys outside London are excluded because they are common to all bases. The selected-area mode assumes one return trip per area; the itinerary mode estimates the first and last stop on each scheduled day. Both assume one London hotel and do not account for arrival/departure flights, within-day travel or hotel moves. Verify with Google Maps and TfL before booking.</div>`);
  const refresh = () => {
    $('lodging-area-list').hidden = mode==='itinerary';
    const checked = [...$('lodging-area-list').querySelectorAll('input:checked')].map(x=>x.value);
    const legs = mode==='itinerary' ? planned.legs : checked.flatMap(id=>[id,id]);
    const ranked = compareBases(legs);
    $('lodging-results').innerHTML = ranked.length ? `<p class="modal-copy">Compared ${legs.length} local access legs. ${mode==='itinerary' && planned.skipped.length ? esc(planned.skipped.length+' legs with unknown/unsupported locations excluded.') : ''}</p><div class="lodging-ranking">${ranked.map((b,i)=>`<article class="lodging-result"><div><span class="eyebrow">${i===0?'LOWEST ESTIMATED COMMUTE':'OPTION '+(i+1)}</span><h3>${esc(b.name)}</h3><small>${esc(b.station)} · ${esc(b.reason)}</small></div><div><strong>${formatTime(b.total*60)}</strong><small>${i===0?'Lowest estimate':'+'+formatTime((b.total-ranked[0].total)*60)}</small><a class="text-button" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?${new URLSearchParams({api:'1',query:b.query})}">Find hotels ↗</a></div></article>`).join('')}</div>` : '<p class="modal-copy">Select at least one area or schedule activities to compare bases.</p>';
  };
  document.querySelectorAll('input[name="lodging-mode"]').forEach(x=>x.onchange=()=>{mode=x.value;refresh();});
  $('lodging-area-list').onchange=refresh;refresh();
}
function googleSetup() {
  modal(`<p class="eyebrow">TRAVEL, WITH A LITTLE MORE CERTAINTY</p><h2 class="modal-title">Connect Google Maps.</h2><div class="modal-copy"><p>${config.googleConfigured ? 'The server has a Google key configured. Routes API access and billing are verified when you calculate a comparison.' : 'Google links work now. Automatic totals need a server-side Google Maps Platform key with Routes API and billing enabled.'}</p><ol><li>Run the project locally: <code>cd london</code>, then <code>npm start</code>.</li><li>Copy <code>.env.example</code> to <code>.env</code> and set <code>GOOGLE_MAPS_API_KEY</code>.</li><li>Restart the server and open its local URL. Restrict the key to Routes API and your server IP where possible.</li></ol><p>The key stays on the server. Every comparison requests each consecutive leg for walking, driving and transit. Up to 20 stops are supported; Google API usage may incur charges.</p><p>The hosted GitHub Pages version has no backend. Run locally for automatic Google totals; its per-leg Google Maps links still work.</p><div class="modal-callout">Google transit supports seven days back and 100 days ahead. October 2027 is outside that window today. Trip settings lets you explicitly choose a nearer comparison date; this does not change your itinerary dates. Driving time does not include Uber pickup waits, availability or fares.</div><p><a href="https://developers.google.com/maps/documentation/routes/get-api-key" target="_blank" rel="noopener noreferrer">Google Routes API setup ↗</a> · <a href="https://developers.google.com/maps/documentation/routes/transit-route" target="_blank" rel="noopener noreferrer">Transit limitations ↗</a></p></div>`);
}
function showSettings() {
  modal(`<p class="eyebrow">MAKE IT YOURS</p><h2 class="modal-title">A few trip details.</h2><div class="modal-copy">Your ten days begin on the departure date from your directory. October 9–18 includes departure day; UK arrival is October 10.</div><form id="settings-form"><div class="form-row"><label>First itinerary day<input id="trip-start" type="date" value="${state.start}" required></label></div><div class="form-row"><label>Google comparison date, optional<input id="comparison-date" type="date" value="${comparisonDate}"></label></div><p class="modal-copy">Leave comparison date blank to use each day's actual date. An override uses that same explicitly chosen date for each comparison; it only changes routing, not your trip.</p><button class="button primary" type="submit">Save details</button></form><div class="modal-callout">Plans save in this browser, on this device. Export a JSON backup to keep or transfer them.</div><div class="modal-actions"><button id="import-plan" class="button">↑ Import itinerary</button><button id="backup-plan" class="button">↓ Export backup</button></div><input id="import-file" type="file" accept="application/json,.json" hidden>`);
  $('settings-form').onsubmit = e => {
    e.preventDefault(); const start = $('trip-start').value;
    try { state = validateState({ ...state, start }, new Set(lookup.keys())); }
    catch (error) { toast(error.message); return; }
    comparisonDate = $('comparison-date').value; routes.clear(); save(); render(); $('modal').close();
  };
  $('backup-plan').onclick = exportPlan;
  $('import-plan').onclick = () => $('import-file').click();
  $('import-file').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      if (file.size > 2000000) throw new Error('This file is too large to be a planner backup.');
      const imported = validateState(JSON.parse(await file.text()), new Set(lookup.keys()));
      modal('<p class="eyebrow">RESTORE YOUR PLAN</p><h2 class="modal-title">Replace this itinerary?</h2><p class="modal-copy">The imported plan will replace all ten days in this browser. Export the current plan first if you want to keep it.</p><div class="modal-actions"><button id="backup-before-import" class="button">Export current plan</button><button id="confirm-import" class="button primary">Replace with imported plan</button></div>');
      $('backup-before-import').onclick = exportPlan;
      $('confirm-import').onclick = () => { state = imported; comparisonDate = ''; routes.clear(); save(); render(); $('modal').close(); toast('Itinerary imported.'); };
    } catch (error) { toast(`Import failed: ${error.message}`); }
  };
}
function editDay() {
  const day = state.days[state.selected];
  modal(`<p class="eyebrow">DAY ${state.selected + 1}</p><h2 class="modal-title">Set the pace.</h2><form id="day-form"><div class="form-row"><label>Day name<input id="day-name" type="text" maxlength="100" value="${esc(day.name)}" placeholder="A day by the river"></label></div><div class="form-row"><label>Start time, London local time<input id="day-start" type="time" value="${day.startTime}" required></label></div><p class="modal-copy">Travel comparisons start after your first visit. Later transit departures account for earlier travel and visit durations.</p><button class="button primary" type="submit">Save day</button></form>`);
  $('day-form').onsubmit = e => { e.preventDefault(); day.name = $('day-name').value.trim(); day.startTime = $('day-start').value; routes.clear(); save(); render(); $('modal').close(); };
}
function exportPlan() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = `london-itinerary-${state.start}.json`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function resetFilters() {
  $('search').value = '';
  filterNames.forEach(n => { const el = $(`filter-${n}`); if (el.type === 'checkbox') el.checked = false; else el.value = ''; });
  mapArea = false; $('area-filter').setAttribute('aria-pressed', 'false'); renderPlaces(); renderMarkers();
}
async function compareRoutes() {
  if (!config.googleConfigured) { googleSetup(); return; }
  const signature = routeSignature(), body = JSON.parse(signature);
  loading = true; renderTravel();
  try {
    const response = await fetch('./api/routes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(450000) });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'Google comparison failed.');
    // Never apply an in-flight response to a changed itinerary or date.
    if (signature === routeSignature()) { routes.set(signature, value); toast(value.modes.some(m => m.error) ? 'Comparison finished with unavailable modes. See leg details.' : 'Google Maps comparison updated.'); }
  } catch (error) { toast(error.name === 'TimeoutError' ? 'Route comparison timed out. Try again.' : error.message); }
  finally { loading = false; renderTravel(); }
}
function setView(board) {
  boardView = board; $('board').hidden = !board; $('map').hidden = board;
  $('view-map').classList.toggle('active', !board); $('view-board').classList.toggle('active', board);
  if (!board && map) map.invalidateSize();
}
function bindEvents() {
  $('search').oninput = () => { renderPlaces(); renderMarkers(); };
  filterNames.forEach(n => { $(`filter-${n}`).onchange = () => { renderPlaces(); renderMarkers(); if (n === 'geo' && !mapArea) fitPoints(filtered); }; });
  $('toggle-filters').onclick = () => { const open = $('filters').classList.toggle('open'); $('toggle-filters').setAttribute('aria-expanded', String(open)); };
  $('clear-filters').onclick = resetFilters;
  $('fit-map').onclick = () => { if (mapArea) { mapArea = false; $('area-filter').setAttribute('aria-pressed', 'false'); renderPlaces(); renderMarkers(); } fitPoints(filtered); };
  $('area-filter').onclick = () => { mapArea = !mapArea; $('area-filter').setAttribute('aria-pressed', String(mapArea)); renderPlaces(); renderMarkers(); };
  $('view-map').onclick = () => setView(false); $('view-board').onclick = () => setView(true);
  $('lodging').onclick = showLodging; $('settings').onclick = showSettings; $('export').onclick = exportPlan; $('edit-day').onclick = editDay;
  $('connect-google').onclick = googleSetup; $('calculate-routes').onclick = compareRoutes;
  $('route-details').onclick = () => { $('leg-details').hidden = !$('leg-details').hidden; };
  $('close-modal').onclick = () => $('modal').close();
  $('modal').addEventListener('click', e => { if (e.target === $('modal')) { const r = $('modal').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $('modal').close(); } });
  $('source-notes').onclick = () => modal(`<p class="eyebrow">YOUR DIRECTORY, PRESERVED</p><h2 class="modal-title">A note on the details.</h2><div class="modal-copy"><p>All ${data.summary.total_entries} records include ${data.summary.england_entries} England entries, plus preserved alternatives in Ireland and Scotland. Source labels identify saved places, friend recommendations, earlier discussion, and the December 26 experience shortlist. Excluded options stay hidden until you enable them in filters.</p><ul>${data.data_notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul><p>Visit durations are category-based planning assumptions, editable per stop. Reservations are guidance, not availability or actual bookings. A booked flag is your own record.</p><p>Map tiles: OpenStreetMap. Pins: your imported approximate coordinates. No invented pin is assigned to a venue that is TBA. Transit proximity does not establish wheelchair or step-free access.</p><p>No attraction images are republished; Commons search links in the source are not direct images.</p><a href="./data/attractions.json" target="_blank" rel="noopener">View current directory JSON ↗</a></div>`);
  document.addEventListener('click', e => {
    const target = e.target.closest('button'); if (!target) return;
    if (target.dataset.selectDay !== undefined) selectDay(Number(target.dataset.selectDay), true);
    else if (target.dataset.add) { addPlace(target.dataset.add); fitDay(); }
    else if (target.dataset.details) showDetails(target.dataset.details);
    else if (target.dataset.remove) { state.days[state.selected].stops = state.days[state.selected].stops.filter(s => s.id !== target.dataset.remove); routes.clear(); save(); render(); }
    else if (target.dataset.reorder !== undefined) {
      const i = Number(target.dataset.reorder), d = Number(target.dataset.direction), stops = state.days[state.selected].stops;
      const [stop] = stops.splice(i, 1); stops.splice(i + d, 0, stop); routes.clear(); save(); render();
    } else if (target.dataset.booking) {
      const id = target.dataset.booking; state.bookings[id] = state.bookings[id] === 'booked' ? 'unbooked' : 'booked'; save(); render();
    } else if (target.dataset.quick) {
      const [field, value] = target.dataset.quick === 'high' ? ['priority', 'high'] : target.dataset.quick === 'near' ? ['access', 'near'] : ['geo', 'London'];
      $(`filter-${field}`).value = $(`filter-${field}`).value === value ? '' : value; renderPlaces(); renderMarkers();
    } else if (target.hasAttribute('data-reset-filters')) resetFilters();
    else if (target.hasAttribute('data-starter')) {
      ['covent-garden', 'cecil-court', 'rock-and-sole-plaice'].forEach(id => moveStop(state, id, state.selected, undefined, durationFor(lookup.get(id))));
      if (!state.days[state.selected].name) state.days[state.selected].name = 'A Covent Garden afternoon';
      routes.clear(); save(); render(); fitDay(); toast('Three places added. Visit durations are editable assumptions.');
    }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset.duration) {
      const stop = state.days[state.selected].stops.find(s => s.id === e.target.dataset.duration), value = Number(e.target.value);
      if (!Number.isInteger(value) || value < 5 || value > 1440) { e.target.value = stop.minutes; toast('Visit duration must be between 5 and 1,440 minutes.'); return; }
      stop.minutes = value; routes.clear(); save(); renderDays(); renderTravel();
      $('day-stats').textContent = `${state.days[state.selected].stops.length} places · ${formatTime(state.days[state.selected].stops.reduce((s, a) => s + a.minutes * 60, 0))} visiting`;
    } else if (e.target.dataset.move && e.target.value !== '') addPlace(e.target.dataset.move, Number(e.target.value));
  });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) && !$('modal').open) { e.preventDefault(); $('search').focus(); }
    const tab = e.target.closest('[role=tab]');
    if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault(); const index = e.key === 'Home' ? 0 : e.key === 'End' ? 9 : (state.selected + (e.key === 'ArrowRight' ? 1 : 9)) % 10;
      selectDay(index, true); document.querySelector(`[data-select-day="${index}"]`).focus();
    }
  });
  document.addEventListener('dragstart', e => {
    const el = e.target.closest('[data-drag-id]'); if (!el) return;
    if (['INPUT', 'SELECT'].includes(e.target.tagName)) { e.preventDefault(); return; }
    dragId = el.dataset.dragId; e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging');
  });
  document.addEventListener('dragover', e => { const zone = e.target.closest('[data-drop-day]'); if (!zone) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; document.querySelectorAll('.drop-over').forEach(el => { if (el !== zone) el.classList.remove('drop-over'); }); zone.classList.add('drop-over'); });
  document.addEventListener('dragleave', e => { const zone = e.target.closest('[data-drop-day]'); if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('drop-over'); });
  document.addEventListener('drop', e => {
    const zone = e.target.closest('[data-drop-day]'); if (!zone) return;
    e.preventDefault(); const id = dragId || e.dataTransfer.getData('text/plain'); if (!lookup.has(id)) return;
    const day = Number(zone.dataset.dropDay);
    let index;
    if (zone.dataset.stopIndex !== undefined) { const r = zone.getBoundingClientRect(); index = Number(zone.dataset.stopIndex) + Number(e.clientY > r.top + r.height / 2); }
    state.selected = day; addPlace(id, day, index);
    document.querySelectorAll('.drop-over').forEach(el => el.classList.remove('drop-over'));
  });
  document.addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.dragging,.drop-over').forEach(el => el.classList.remove('dragging', 'drop-over')); });
}
async function init() {
  try {
    const response = await fetch('./data/attractions.json'); if (!response.ok) throw new Error('Attraction directory could not load.');
    data = await response.json(); lookup = new Map(data.attractions.map(a => [a.id, a]));
    state = initialState(data);
    try { const stored = localStorage.getItem(key); if (stored) state = validateState(JSON.parse(stored), new Set(lookup.keys())); }
    catch { toast('Saved plan could not be loaded. Import a backup to restore it.'); }
    try { const response = await fetch('./api/config'); if (response.ok && response.headers.get('content-type')?.includes('application/json')) config = await response.json(); } catch { /* Static hosting uses Google Maps links and rough estimates. */ }
    initMap(); bindEvents(); render();
  } catch (error) { $('place-list').textContent = error.message; toast('Start the project with npm start, then open the printed URL.'); }
}
init();
