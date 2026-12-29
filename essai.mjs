import { lire } from './scan/serpapi.mjs';
const { SERPAPI_KEY: moi, SERPAPI_KEY_TOKYO: ami } = process.env;
const base = { engine: 'google_flights', departure_id: 'CDG,ORY', currency: 'EUR', hl: 'fr', gl: 'fr', type: 1, adults: 1, sort_by: 2 };
const tous = (j) => [...(j.best_flights ?? []), ...(j.other_flights ?? [])].filter((v) => v.price && v.flights?.length).sort((a, b) => a.price - b.price);
const court = (v) => `${v.price} € ${v.total_duration} min | ${v.flights.map((f) => `${f.departure_airport.id} ${f.departure_airport.time} > ${f.arrival_airport.id} ${f.arrival_airport.time} ${f.flight_number}`).join(' / ')} | ${JSON.stringify(v.extensions)}`;
async function retour(nom, params, vol, cle) {
  console.log(`\n=== ${nom} : aller ${court(vol)}\njeton ${vol.departure_token?.length} caractères`);
  try {
    const j = await lire('/search.json', { ...params, departure_token: vol.departure_token }, cle);
    const r = tous(j);
    console.log(`best ${j.best_flights?.length ?? 0}, other ${j.other_flights?.length ?? 0}, clés ${Object.keys(j)}`);
    r.slice(0, 12).forEach((v) => console.log('  ', court(v)));
    console.log('lien', j.search_metadata?.google_flights_url);
    return r;
  } catch (e) { console.log('ERREUR', e.message); return []; }
}
const d1 = { ...base, outbound_date: '2027-07-15', return_date: '2027-07-27' };
const groupe = await lire('/search.json', { ...d1, arrival_id: 'MIA,FLL,LAX' }, moi);
const vers = (ids) => tous(groupe).filter((v) => ids.includes(v.flights.at(-1).arrival_airport.id));
const miami = vers(['MIA', 'FLL']);
const direct = miami.find((v) => v.flights.length === 1) ?? miami[0];
const [a, b] = await Promise.all([
  retour('Miami direct', { ...d1, arrival_id: 'MIA,FLL' }, direct, ami),
  retour('Los Angeles', { ...d1, arrival_id: 'LAX' }, vers(['LAX'])[0], ami),
]);
const d2 = { ...base, arrival_id: 'HND,NRT', outbound_date: '2027-07-16', return_date: '2027-07-29' };
const tokyo = tous(await lire('/search.json', d2, ami));
const c = await retour('Tokyo', d2, tokyo[0], ami);
console.log('\nBRUT', JSON.stringify([b[0], b[1]]));
