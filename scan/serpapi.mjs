// Lecture de Google Flights par SerpApi. Doc : https://serpapi.com/google-flights-api
import { utiles } from '../site/js/choix.js';
import { ecart, jourAParis } from '../site/js/dates.js';

const BASE = 'https://serpapi.com';
const OPTIONS_MAX = 5; // vols gardés par date
const NOTE_MIN = 4; // sur 5, pour les hôtels
const HOTELS_MIN = 5;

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

const chercher = (moteur, config, params, apiKey) =>
  lire(
    '/search.json',
    {
      engine: moteur,
      departure_id: config.departs.join(','),
      currency: 'EUR',
      hl: 'fr',
      gl: 'fr',
      type: 1, // aller-retour
      adults: config.adultes,
      ...params,
    },
    apiKey,
  );

// Le quota du compte. Cette demande ne compte pas comme une recherche.
export const compte = (apiKey) => lire('/account.json', {}, apiKey);

// Cherche une ou plusieurs villes d'un coup et renvoie { idVille: prix }.
// Attention : groupée avec des villes moins chères, une ville lointaine perd ses vols les moins chers.
export async function chercherVilles(config, villes, paire, apiKey) {
  const params = {
    arrival_id: villes.flatMap((v) => v.arrivees).join(','),
    outbound_date: paire.depart,
    return_date: paire.retour,
    sort_by: 2, // par prix
  };
  const json = await chercher('google_flights', config, params, apiKey);
  return Object.fromEntries(
    villes.map((ville) => {
      const vol = lireVols(json, ville.arrivees);
      // Le lien d'une recherche groupée mélangerait les villes.
      if (villes.length > 1 && vol.prix != null) vol.lien = lienVille(ville.nom, paire);
      return [ville.id, vol];
    }),
  );
}

function lienVille(nom, { depart, retour }) {
  const q = `Flights from Paris to ${nom} on ${depart} through ${retour}`;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q, curr: 'EUR', hl: 'fr', gl: 'fr' })}`;
}

// Les bons plans vers toutes les destinations, pour une fenêtre de départs.
export async function chercherDeals(config, fenetre, apiKey) {
  const params = {
    outbound_date: `${fenetre.debut},${fenetre.fin}`,
    trip_length: `${fenetre.min},${fenetre.max}`,
  };
  return lireDeals(await chercher('google_flights_deals', config, params, apiKey));
}

// Les hôtels de 3 et 4 étoiles d'une ville, du moins cher au plus cher, pour une chambre à "parChambre" personnes.
export async function chercherHotels({ logement }, ville, { depart, retour }, apiKey) {
  const params = {
    engine: 'google_hotels',
    q: `Hôtels à ${ville.nom}`,
    check_in_date: depart,
    check_out_date: retour,
    adults: logement.parChambre,
    hotel_class: '3,4',
    rating: 8, // notés 4 sur 5 ou plus
    sort_by: 3, // par prix
    currency: 'EUR',
    hl: 'fr',
    gl: 'fr',
  };
  return lireHotels(await lire('/search.json', params, apiKey), ecart(depart, retour));
}

// Le site affiche ces adresses telles quelles : on ne garde que celles de Google.
const siCommence = (debut) => (url) => (typeof url === 'string' && url.startsWith(debut) ? url : null);
const lienGoogle = siCommence('https://www.google.com/');
const logo = siCommence('https://www.gstatic.com/flights/');
const IMAGE = /^https:\/\/[\w.-]+\.(gstatic|googleusercontent)\.com\//;
const image = (url) => (IMAGE.test(url ?? '') ? url : null);

function resume(v) {
  const vols = v.flights;
  return {
    prix: Math.round(v.price),
    compagnie: [...new Set(vols.map((x) => x.airline))].join(' + '),
    escales: vols.length - 1,
    duree: v.total_duration ?? null,
    de: vols[0].departure_airport.id,
    vers: vols.at(-1).arrival_airport.id,
  };
}

function lireCo2(emissions) {
  if (!Number.isFinite(emissions?.this_flight)) return null;
  return { kg: Math.round(emissions.this_flight / 1000), ecart: emissions.difference_percent ?? null };
}

// Google décrit les conditions du billet en anglais. null : il n'en dit rien.
// Il annonce parfois "Full refund" sur les tarifs les moins chers, ce qui paraît douteux : on ne l'affiche pas.
function lireConditions(phrases = []) {
  const dit = (regle) => phrases.some((p) => regle.test(p));
  let valise = null;
  if (dit(/checked bag/i)) valise = dit(/checked bag.*(fee|not )|no checked bag/i) ? 'payante' : 'comprise';
  return { valise, nonRemboursable: dit(/non-refundable/i) };
}

// Tout ce que Google sait du trajet aller. Le retour demanderait une deuxième recherche.
function details(v) {
  return {
    ...resume(v),
    depart: v.flights[0].departure_airport.time ?? null,
    arrivee: v.flights.at(-1).arrival_airport.time ?? null,
    co2: lireCo2(v.carbon_emissions),
    ...lireConditions(v.extensions),
    vols: v.flights.map((x) => ({
      de: x.departure_airport.id,
      vers: x.arrival_airport.id,
      depart: x.departure_airport.time ?? null,
      arrivee: x.arrival_airport.time ?? null,
      duree: x.duration ?? null,
      compagnie: x.airline ?? '',
      logo: logo(x.airline_logo),
      numero: x.flight_number ?? null,
      avion: x.airplane ?? null,
      jambes: x.legroom ?? null,
      services: (x.extensions ?? []).filter((e) => !/carbon|co2|jambes|legroom/i.test(e)),
      retards: x.often_delayed_by_over_30_min === true,
    })),
    correspondances: (v.layovers ?? []).map((l) => ({
      id: l.id,
      nom: l.name ?? '',
      duree: l.duration ?? null,
      nuit: l.overnight === true,
    })),
  };
}

// Les vols d'une recherche vers une ville : le moins cher, le direct le moins cher et ceux qui valent le coup.
export function lireVols(json, arrivees) {
  const vols = [...(json.best_flights ?? []), ...(json.other_flights ?? [])]
    .filter((v) => Number.isFinite(v.price) && v.price > 0 && v.flights?.length)
    .filter((v) => arrivees.includes(v.flights.at(-1).arrival_airport.id))
    .sort((a, b) => a.price - b.price || (a.total_duration ?? Infinity) - (b.total_duration ?? Infinity));
  if (!vols.length) return { prix: null };

  const options = vols.map(details);
  const direct = options.findIndex((o) => o.escales === 0);
  const { typical_price_range: habituel, price_history: historique } = json.price_insights ?? {};
  return {
    ...resume(vols[0]),
    direct: direct < 0 ? null : resume(vols[direct]),
    options: utiles(options, { toujours: options[direct] }).slice(0, OPTIONS_MAX),
    habituel: Array.isArray(habituel) && habituel.length === 2 ? habituel : null,
    // Le prix de ces dates, jour par jour, depuis deux mois. Google ne le donne que pour une ville cherchée seule.
    historique: (historique ?? []).map(([secondes, prix]) => ({ jour: jourAParis(secondes * 1000), prix })),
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

// Le prix d'une nuit, taxes comprises, pour la chambre entière. "nuit" est le prix du milieu de la liste : un hôtel
// anormalement bon marché ne fausse pas le budget. Il est null s'il y a trop peu d'hôtels pour en juger.
export function lireHotels(json, nuits) {
  const hotels = (json.properties ?? [])
    .filter((h) => h.type !== 'vacation rental' && h.name && h.overall_rating >= NOTE_MIN)
    .map((h) => ({
      nom: h.name,
      note: h.overall_rating,
      nuit: Math.round(h.total_rate?.extracted_lowest / nuits || h.rate_per_night?.extracted_lowest || 0),
    }))
    .filter((h) => h.nuit > 0)
    .sort((a, b) => a.nuit - b.nuit);
  if (hotels.length < HOTELS_MIN) return { nuit: null, hotels: [] };
  const milieu = Math.floor((hotels.length - 1) / 2);
  return { nuit: hotels[milieu].nuit, hotels: hotels.slice(milieu - 1, milieu + 2) };
}
