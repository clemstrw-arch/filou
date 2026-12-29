// Choisir entre plusieurs vols, selon leur prix, leur durée et leurs dates.
import { datesDe, ecart } from './dates.js';

const PRIX_HEURE = 20; // ce que vaut une heure de voyage en moins, en euros
const PRIX_HEURE_MAX = 100; // au-delà de ce prix, une heure gagnée ne vaut plus le coup
export const GAIN_MIN = 0.5; // un vol plus cher doit faire gagner au moins une demi-heure pour être proposé

export const compromis = (prix, minutes) => prix + (minutes / 60) * PRIX_HEURE;

// Du moins cher au plus cher. À égalité, le plus rapide, puis le plus proche des dates idéales.
export function trier(vols, ideal) {
  const [depart, retour] = datesDe(ideal);
  const loin = (vol) => {
    const [d, r] = datesDe(vol.cle);
    return Math.abs(ecart(d, depart)) + Math.abs(ecart(r, retour));
  };
  return vols.filter((vol) => vol.duree).sort((a, b) => a.prix - b.prix || a.duree - b.duree || loin(a) - loin(b));
}

// Garde les vols qui valent leur prix : chaque vol plus cher que le précédent doit faire gagner assez de temps.
// "vols" va du moins cher au plus cher. "toujours" : un vol à garder même si l'heure gagnée coûte trop cher.
export function utiles(vols, { gainMin = 0, toujours = null } = {}) {
  const gardes = [];
  for (const vol of vols) {
    const avant = gardes.at(-1);
    const heures = avant && vol.duree ? (avant.duree - vol.duree) / 60 : 0;
    const plusRapide = heures > 0 && heures >= gainMin;
    const rentable = vol.prix - avant?.prix <= heures * PRIX_HEURE_MAX || vol === toujours;
    if (!avant || (plusRapide && rentable)) gardes.push(vol);
  }
  return gardes;
}

// Les vols de la réglette. Un vol direct ou plus rapide n'y est pas si l'heure gagnée coûte trop cher.
export const crans = (vols, ideal) => utiles(trier(vols, ideal), { gainMin: GAIN_MIN });
