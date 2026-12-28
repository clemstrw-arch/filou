// Essai jetable : une seule recherche peut-elle couvrir plusieurs villes ?
const cle = process.env.SERPAPI_KEY;
const chercher = async (nom, arrivees, plus = {}) => {
  const p = { engine: 'google_flights', departure_id: 'CDG,ORY', arrival_id: arrivees, outbound_date: '2027-07-17', return_date: '2027-07-27', currency: 'EUR', hl: 'fr', gl: 'fr', type: 1, adults: 1, ...plus, api_key: cle };
  const r = await fetch('https://serpapi.com/search.json?' + new URLSearchParams(p)).then((x) => x.json()).catch(() => ({ error: 'injoignable' }));
  if (r.error) { console.log(nom, 'ERREUR', String(r.error).replaceAll(cle, '***')); return; }
  const vols = [...(r.best_flights ?? []), ...(r.other_flights ?? [])].filter((v) => v.price);
  const par = {};
  for (const v of vols) {
    const a = v.flights.at(-1).arrival_airport.id;
    const x = (par[a] ??= { n: 0, min: Infinity, direct: Infinity });
    x.n++; if (v.price < x.min) { x.min = v.price; x.qui = v.flights.map((f) => f.airline).join('+'); x.duree = v.total_duration; }
    if (v.flights.length === 1 && v.price < x.direct) { x.direct = v.price; x.quiDirect = v.flights[0].airline; }
  }
  console.log(nom, 'total', vols.length, JSON.stringify(par), JSON.stringify(r.price_insights?.typical_price_range ?? null), r.price_insights?.lowest_price ?? null);
};
await chercher('TOUT', 'MIA,FLL,LAX,NRT,HND', { sort_by: 2 });
await chercher('LA', 'LAX', { sort_by: 2 });
await chercher('TOKYO', 'NRT,HND', { sort_by: 2 });
