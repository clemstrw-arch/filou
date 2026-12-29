// Le prix d'une nuit dans un quartier, à l'hôtel ou en Airbnb.
// Docs : https://serpapi.com/google-hotels-api et https://serpapi.com/airbnb-search-api
import { ecart } from '../site/js/dates.js';
import { lire } from './serpapi.mjs';

const REPONSES_MIN = 5; // en dessous, on ne peut pas juger des prix du quartier
const RAYON = 2; // en km : plus loin du centre, ce n'est plus le quartier
const NOTE_HOTEL = 4; // sur 5
const NOTE_AIRBNB = 4.5; // sur Airbnb, presque tout le monde a plus de 4

// "voyage" : { quartier, ville, sejour: { depart, retour }, personnes }
export async function chercherHotels({ quartier, ville, sejour, personnes }, apiKey) {
  const q = `Hôtels à ${quartier.nom}, ${ville.nom}`;
  const params = {
    engine: 'google_hotels',
    q,
    check_in_date: sejour.depart,
    check_out_date: sejour.retour,
    adults: personnes,
    hotel_class: '3,4',
    rating: 8, // notés 4 sur 5 ou plus
    currency: 'EUR',
    hl: 'fr',
    gl: 'fr',
  };
  const json = await lire('/search.json', params, apiKey);
  return { ...lireHotels(json, { centre: quartier.centre, nuits: nuitsDe(sejour), personnes }), page: surGoogle(q) };
}

export async function chercherAirbnb({ quartier, ville, sejour, personnes }, apiKey) {
  const params = {
    engine: 'airbnb',
    q: `${quartier.nom}, ${ville.nom}`,
    airbnb_domain: 'airbnb.fr',
    currency: 'EUR',
    check_in_date: sejour.depart,
    check_out_date: sejour.retour,
    adults: personnes,
    room_type: 'entire_home',
  };
  const json = await lire('/search.json', params, apiKey);
  return {
    ...lireAirbnb(json, { centre: quartier.centre, nuits: nuitsDe(sejour), personnes }),
    page: lienAirbnb(json.search_metadata?.airbnb_url),
  };
}

const nuitsDe = ({ depart, retour }) => ecart(depart, retour);
const surGoogle = (q) =>
  `https://www.google.com/travel/search?${new URLSearchParams({ q, hl: 'fr', gl: 'fr', curr: 'EUR' })}`;
const lienAirbnb = (url) => (/^https:\/\/www\.airbnb\.fr\//.test(url ?? '') ? url : null);

// Pour les hôtels, taxes comprises. Google donne le prix de la chambre entière.
export function lireHotels(json, { centre, nuits, personnes }) {
  const hotels = (json.properties ?? [])
    .filter((h) => h.type !== 'vacation rental' && h.overall_rating >= NOTE_HOTEL)
    .map((h) => ({
      nom: h.name,
      note: h.overall_rating,
      nuit: (h.total_rate?.extracted_lowest / nuits || h.rate_per_night?.extracted_lowest) / personnes,
      lien: surGoogle(h.name),
      lieu: h.gps_coordinates,
    }));
  return prixDuQuartier(hotels, centre);
}

// Pour les Airbnb, frais compris. Le prix est celui de tout le séjour.
export function lireAirbnb(json, { centre, nuits, personnes }) {
  const logements = (json.organic_results ?? [])
    .filter((a) => a.rating >= NOTE_AIRBNB)
    .map((a) => ({
      nom: a.name,
      note: a.rating,
      nuit: a.extracted_price / nuits / personnes,
      lien: lienAirbnb(a.link),
      lieu: a.gps_coordinates,
    }));
  return prixDuQuartier(logements, centre);
}

// Le prix d'une nuit par personne : bas, mais facile à trouver, puisqu'un logement sur quatre est moins cher.
// Les exemples sont les trois logements autour de ce prix. "nuit" est null s'il y a trop peu de réponses.
function prixDuQuartier(logements, centre) {
  const bons = logements
    .filter((l) => l.nom && l.nuit > 0 && l.lieu && distance(centre, l.lieu) <= RAYON)
    .map(({ lieu, ...l }) => ({ ...l, nuit: Math.round(l.nuit) }))
    .sort((a, b) => a.nuit - b.nuit);
  if (bons.length < REPONSES_MIN) return { nuit: null, nombre: bons.length, exemples: [] };
  const quart = Math.floor(bons.length / 4);
  return { nuit: bons[quart].nuit, nombre: bons.length, exemples: bons.slice(quart - 1, quart + 2) };
}

// En km. À l'échelle d'une ville, la Terre est plate.
function distance([lat, lon], { latitude, longitude }) {
  const DEGRE = 111.2;
  return Math.hypot(latitude - lat, (longitude - lon) * Math.cos((lat * Math.PI) / 180)) * DEGRE;
}
