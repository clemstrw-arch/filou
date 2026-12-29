// Noms et positions des aéroports.
import { aeroports } from './aeroports.js';
import { escales } from './textes.js';

// Les villes qui ont plusieurs aéroports.
const PRECIS = {
  CDG: 'Paris Charles-de-Gaulle',
  ORY: 'Paris Orly',
  LHR: 'Londres Heathrow',
  LGW: 'Londres Gatwick',
  JFK: 'New York JFK',
  EWR: 'New York Newark',
};

export const nomVille = (id) => aeroports[id]?.[2] ?? id;
export const nomAeroport = (id) => PRECIS[id] ?? nomVille(id);

export function position(id) {
  const [lat, lon] = aeroports[id] ?? [];
  return lat === undefined ? null : { lat, lon };
}

// "Direct", "1 escale à Belgrade", "2 escales à Londres et New York".
export function parOu({ escales: nombre, correspondances }) {
  const villes = correspondances.map((c) => nomVille(c.id)).join(' et ');
  return nombre && villes ? `${escales(nombre)} à ${villes}` : escales(nombre);
}
