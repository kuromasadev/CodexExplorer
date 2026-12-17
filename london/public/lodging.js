// Deliberately approximate, no routing API or live hotel prices. Minutes represent local
// door-to-area travel or access to a London rail departure station, not onward excursions.
export const areas = [
{id:'westend',name:'West End / Bloomsbury',note:'Cursed Child, tea, theatre, Covent Garden, British Museum',center:[51.515,-.126]},
{id:'north',name:'King’s Cross / Camden',note:'Platform 9¾, Canopy Market, KOKO',center:[51.535,-.132]},
{id:'city',name:'City / Shoreditch',note:'Leadenhall, Guildhall, skyline restaurants, Fabric',center:[51.517,-.086]},
{id:'river',name:'London Bridge / South Bank',note:'Tower Bridge, Potters Fields, Borough Market, Globe, National Theatre',center:[51.505,-.087]},
{id:'royal',name:'Royal Westminster',note:'Buckingham Palace, Big Ben, St James’s Park',center:[51.501,-.135]},
{id:'west',name:'Kensington / Notting Hill / Marylebone',note:'Design Museum, Oxford Street, Regent’s Park',center:[51.512,-.178]},
{id:'spurs',name:'Tottenham stadium',note:'Match or tour; allow extra time on matchdays',center:[51.604,-.067]},
{id:'euston',name:'Euston rail gateway',note:'Warner Bros. Studio Tour (onward Watford train/shuttle excluded)',center:[51.528,-.133]},
{id:'paddington',name:'Paddington rail gateway',note:'Oxford / Windsor / Bath / Cotswolds (onward train excluded)',center:[51.516,-.176]},
{id:'kingsrail',name:'King’s Cross rail gateway',note:'York / North Yorkshire Moors Railway (onward train and transfer excluded)',center:[51.531,-.123]},
{id:'maryrail',name:'Marylebone rail gateway',note:'Chinnor / Warwick (onward train excluded)',center:[51.522,-.163]},
{id:'east',name:'Liverpool Street rail gateway',note:'Epping Ongar and other east-side outings (onward travel excluded)',center:[51.518,-.082]},
{id:'south',name:'South / southeast London',note:'Severndroog Castle, Brockwell miniature railway',center:[51.472,-.077]},
{id:'waterloo',name:'Waterloo rail gateway',note:'Ascot / Hampton Court / southwest outings (onward train excluded)',center:[51.503,-.113]}
];
export const bases = [
{id:'kingscross',name:'King’s Cross / St Pancras',station:'King’s Cross St Pancras or Euston',query:'Premier Inn Kings Cross St Pancras London',reason:'Best rail-first base; useful for Tottenham, Camden, Watford and York.',minutes:[16,8,23,26,24,34,36,10,22,6,23,18,45,24]},
{id:'bloomsbury',name:'Bloomsbury / Holborn',station:'Russell Square or Holborn',query:'Budget hotels Bloomsbury Holborn London',reason:'Balanced and quieter; close to theatre, British Museum and Euston.',minutes:[9,16,18,23,21,30,40,16,22,16,22,18,45,23]},
{id:'tcr',name:'Tottenham Court Road / Soho',station:'Tottenham Court Road',query:'Premier Inn Tottenham Court Road Soho London',reason:'Theatre-first base; Elizabeth line gives easy Paddington and City access.',minutes:[5,22,16,23,17,26,43,20,14,21,21,15,45,22]},
{id:'farringdon',name:'Farringdon / Clerkenwell',station:'Farringdon',query:'Hotels Farringdon Clerkenwell London',reason:'Handy for the City, Elizabeth line, Thameslink and King’s Cross.',minutes:[17,16,10,21,25,34,40,16,16,12,26,10,42,24]},
{id:'bridge',name:'London Bridge / Tower Bridge',station:'London Bridge',query:'Premier Inn London Bridge Tower Bridge London',reason:'Lovely riverside setting, especially for the Globe, Borough Market and Tower Bridge.',minutes:[25,31,16,7,24,39,50,31,31,28,36,23,34,16]},
{id:'paddington',name:'Paddington / Marylebone',station:'Paddington',query:'Premier Inn Paddington Marylebone London',reason:'Best if western rail excursions dominate; less convenient for east and north London.',minutes:[19,27,25,32,24,15,50,25,6,25,13,23,53,31]},
{id:'kensington',name:'South Kensington / Notting Hill',station:'South Kensington',query:'Premier Inn South Kensington London',reason:'Elegant streets and museums; longer trips to football, Camden and the City.',minutes:[27,35,36,38,21,9,55,33,23,35,29,35,52,31]}
];
const exactAreas = new Map([
['warner-bros-studio-tour-london','euston'],['tottenham-hotspur-stadium-tour','spurs'],['tottenham-hotspur-home-match','spurs'],['dare-skywalk-tottenham','spurs'],['drumsheds','spurs'],['epping-ongar-railway','east'],['bluebell-railway','river'],['chinnor-and-princes-risborough-railway','maryrail'],['warwick-castle','maryrail'],['cholsey-and-wallingford-railway','paddington'],['hampton-court-palace','waterloo'],['kempton-park-jump-racing','waterloo'],['leeds-castle-kent','south'],['heathrow-airport',null],['medieval-themed-dinner',null]
]);
export function areaFor(a) {
  if (!a || a.trip_scope !== 'england' || a.planning_status === 'excluded') return null;
  if (exactAreas.has(a.id)) return exactAreas.get(a.id);
  if (/oxford|windsor|bath|cotswolds/i.test(a.region)) return 'paddington';
  if (/ascot/i.test(a.region)) return 'waterloo';
  if (/north yorkshire|^york$/i.test(a.region)) return 'kingsrail';
  if (!/london/i.test(a.region)) return null;
  if (/tottenham/i.test(a.name) && /stadium|match/i.test(a.name)) return 'spurs';
  if (!Number.isFinite(a.location?.latitude) || !Number.isFinite(a.location?.longitude)) return null;
  if (a.location.latitude < 51.48) return 'south';
  // Nearest narrative sightseeing cluster; rail gateways are assigned explicitly.
  const geo = areas.filter(v => ['westend','north','city','river','royal','west','spurs','south'].includes(v.id));
  return geo.slice().sort((x,y)=>dist(a,x)-dist(a,y))[0].id;
}
function dist(a,v){return (a.location.latitude-v.center[0])**2 + ((a.location.longitude-v.center[1])*.62)**2;}
export function itineraryLegs(state,lookup) {
  const legs=[], skipped=[];
  for (const day of state.days) {
    if (!day.stops.length) continue;
    const start=lookup.get(day.stops[0].id), end=lookup.get(day.stops.at(-1).id);
    for (const a of [start,end]) { const id=areaFor(a); if(id) legs.push(id); else skipped.push(a?.name || 'Unknown activity'); }
  }
  return {legs,skipped};
}
export function compareBases(legs) {
  if (!legs.length) return [];
  if(legs.some(id=>!areas.some(a=>a.id===id))) throw new Error('Unknown area');
  return bases.map(base=>({...base,total:legs.reduce((sum,id)=>sum+base.minutes[areas.findIndex(a=>a.id===id)],0)})).sort((a,b)=>a.total-b.total || a.name.localeCompare(b.name));
}
