const K = process.env.SERPAPI_KEY;
const lire = async (chemin, p = {}) => { const r = await fetch(`https://serpapi.com${chemin}?${new URLSearchParams({ ...p, api_key: K })}`, { signal: AbortSignal.timeout(90000) }); const j = await r.json(); if (j.error) console.log('ERREUR', String(j.error).replaceAll(K, '***')); return j; };
const base = { engine: 'google_flights', currency: 'EUR', hl: 'fr', gl: 'fr', adults: 1 };
const ar = { ...base, type: 1, departure_id: 'CDG,ORY', arrival_id: 'MIA,FLL', outbound_date: '2027-07-17', return_date: '2027-07-29' };
const quota = async (q) => console.log(q, (await lire('/account.json')).total_searches_left);
const montrer = (nom, j) => { console.log(`== ${nom}\n  bagages :`, JSON.stringify(j.baggage_prices)); for (const o of (j.booking_options ?? []).slice(0, 6)) for (const [k, x] of Object.entries(o)) if (x?.book_with) console.log('  ', k, '|', x.book_with, '|', x.option_title ?? '-', '|', x.price, '|', JSON.stringify(x.baggage_prices)); };
await quota('avant');
const j = await lire('/search.json', { ...ar, sort_by: 2 });
const vols = [...(j.best_flights ?? []), ...(j.other_flights ?? [])].filter((v) => v.price).sort((a, b) => a.price - b.price);
for (const v of vols.slice(0, 8)) console.log(v.price, v.flights.map((f) => `${f.airline} ${f.flight_number}`).join(' + '), v.departure_token ? 'jeton' : 'sans jeton', JSON.stringify(v.extensions ?? null));
console.log('prix habituel', JSON.stringify(j.price_insights?.typical_price_range), j.price_insights?.price_level, 'historique', j.price_insights?.price_history?.length, JSON.stringify(j.price_insights?.price_history?.slice(0, 2)), JSON.stringify(j.price_insights?.price_history?.slice(-2)));
for (const nom of ['Air Serbia', 'French bee']) {
  const v = vols.find((x) => x.flights.every((f) => f.airline === nom));
  if (!v) { console.log('absent', nom); continue; }
  const r = await lire('/search.json', { ...ar, departure_token: v.departure_token });
  const retours = [...(r.best_flights ?? []), ...(r.other_flights ?? [])].filter((x) => x.price).sort((a, b) => a.price - b.price);
  console.log(nom, 'retours', retours.length, retours[0]?.price, retours[0]?.flights.map((f) => f.flight_number).join('+'));
  if (retours[0]?.booking_token) montrer(`${nom} aller-retour`, await lire('/search.json', { ...ar, booking_token: retours[0].booking_token }));
  const outbound = v.flights.map((f) => ({ flight_number: f.flight_number.replace(' ', ''), departure_id: f.departure_airport.id, arrival_id: f.arrival_airport.id, date: f.departure_airport.time.slice(0, 10) }));
  montrer(`${nom} aller simple`, await lire('/search.json', { ...base, type: 2, selected_flights_json: JSON.stringify({ outbound }) }));
}
await quota('après');
