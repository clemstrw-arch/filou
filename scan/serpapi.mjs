// Lecture de Google Flights par SerpApi. Doc : https://serpapi.com/google-flights-api
const BASE = 'https://serpapi.com';

export class ErreurBloquante extends Error {}

async function lire(chemin, params, apiKey) {
  const url = `${BASE}${chemin}?${new URLSearchParams({ ...params, api_key: apiKey })}`;
  let reponse;
  try {
    reponse = await fetch(url, { signal: AbortSignal.timeout(90000) });
  } catch (e) {
    // Jamais l'adresse complète dans un message : elle contient la clé.
    throw new Error(`SerpApi injoignable (${e.cause?.code ?? e.name})`);
  }
  const json = await reponse.json().catch(() => ({}));
  if (reponse.status === 401 || reponse.status === 403) throw new ErreurBloquante('Clé SerpApi refusée');
  if (reponse.status === 429) throw new ErreurBloquante('Quota SerpApi épuisé');
  if (json.error && /any results/i.test(json.error)) return { vide: true, ...json };
  if (json.error || !reponse.ok) {
    throw new Error(String(json.error || `SerpApi a répondu ${reponse.status}`).replaceAll(apiKey, '***'));
  }
  return json;
}

const commun = (c) => ({ currency: 'EUR', hl: 'fr', gl: 'fr', type: 1, adults: c.adultes });

export const compte = (apiKey) => lire('/account.json', {}, apiKey);

// Cherche une ou plusieurs villes d'un coup et renvoie { idVille: prix }.
// Attention : groupée avec des villes moins chères, une ville lointaine perd ses vols les moins chers.
export async function chercherVilles(config, villes, paire, apiKey) {
  const json = await lire('/search.json', {
    engine: 'google_flights',
    departure_id: config.departs.join(','),
    arrival_id: villes.flatMap((v) => v.arrivees).join(','),
    outbound_date: paire.depart,
    return_date: paire.retour,
    sort_by: 2,
    ...commun(config),
  }, apiKey);
  return Object.fromEntries(villes.map((v) => {
    const r = lireVols(json, v.arrivees);
    // Le lien d'une recherche groupée mélangerait les villes.
    if (villes.length > 1 && r.prix != null) r.lien = lienVille(v.nom, paire);
    return [v.id, r];
  }));
}

const lienVille = (nom, p) => 'https://www.google.com/travel/flights?' + new URLSearchParams({
  q: `Flights from Paris to ${nom} on ${p.depart} through ${p.retour}`, curr: 'EUR', hl: 'fr', gl: 'fr',
});

export async function chercherDeals(config, f, apiKey) {
  const json = await lire('/search.json', {
    engine: 'google_flights_deals',
    departure_id: config.departs.join(','),
    outbound_date: `${f.debut},${f.fin}`,
    trip_length: `${f.min},${f.max}`,
    ...commun(config),
  }, apiKey);
  return lireDeals(json);
}

const lienGoogle = (u) => (typeof u === 'string' && u.startsWith('https://www.google.com/') ? u : null);
const image = (u) => (typeof u === 'string' && /^https:\/\/[\w.-]+\.(gstatic|googleusercontent)\.com\//.test(u) ? u : null);

function offre(v) {
  const s = v.flights;
  return {
    prix: Math.round(v.price),
    compagnie: [...new Set(s.map((x) => x.airline))].join(' + '),
    escales: s.length - 1,
    duree: v.total_duration ?? null,
    de: s[0].departure_airport.id,
    vers: s.at(-1).arrival_airport.id,
    heure: s[0].departure_airport.time?.slice(-5) ?? null,
  };
}

export function lireVols(json, arrivees) {
  const vols = [...(json.best_flights ?? []), ...(json.other_flights ?? [])]
    .filter((v) => Number.isFinite(v.price) && v.price > 0 && v.flights?.length)
    .map(offre)
    .filter((v) => arrivees.includes(v.vers))
    .sort((a, b) => a.prix - b.prix);
  if (!vols.length) return { prix: null };
  const habituel = json.price_insights?.typical_price_range;
  return {
    ...vols[0],
    direct: vols.find((v) => v.escales === 0) ?? null,
    habituel: Array.isArray(habituel) && habituel.length === 2 ? habituel : null,
    lien: lienGoogle(json.search_metadata?.google_flights_url),
  };
}

export function lireDeals(json) {
  return (json.deals ?? [])
    .filter((d) => Number.isFinite(d.price) && d.price > 0 && d.outbound_date && d.return_date)
    .map((d) => ({
      ville: d.name,
      pays: d.country ?? '',
      prix: Math.round(d.price),
      prixMoyen: d.average_price ?? null,
      remise: d.discount_percentage ?? null,
      depart: d.outbound_date,
      retour: d.return_date,
      de: d.departure_airport_code ?? '',
      vers: d.arrival_airport_code ?? '',
      escales: d.stops ?? null,
      duree: d.flight_duration ?? null,
      compagnie: d.airline ?? '',
      lien: lienGoogle(d.flight_link),
      image: image(d.thumbnail),
    }));
}
