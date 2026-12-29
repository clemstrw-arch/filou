// Choisir entre plusieurs vols, selon leur prix, leur temps de trajet et leurs dates.
import { datesDe, ecart } from './dates.js';
import { parRetour, retourChoisi, supposerRetours, tempsTotal } from './retour.js';

const PRIX_HEURE = 20; // ce que vaut une heure de voyage en moins, en euros
const PRIX_HEURE_MAX = 100; // au-delà de ce prix, une heure gagnée ne vaut plus le coup
export const GAIN_MIN = 0.5; // un vol plus cher doit faire gagner au moins une demi-heure par trajet

// Le meilleur compromis entre le prix et le temps de tout le voyage. "prix" donne le prix à compter pour un vol.
export function meilleurCompromis(vols, prix = (vol) => vol.prix) {
  const cout = (vol) => prix(vol) + (tempsTotal(vol) / 60) * PRIX_HEURE;
  return vols.reduce((mieux, autre) => (cout(autre) < cout(mieux) ? autre : mieux));
}

// Tous les voyages possibles, chaque aller avec chacun de ses retours, du moins cher au plus cher.
// À égalité, le plus rapide, puis celui dont le retour est connu, puis le plus proche des dates idéales.
export function trier(vols, ideal) {
  const [depart, retour] = datesDe(ideal);
  const loin = (vol) => {
    const [d, r] = datesDe(vol.cle);
    return Math.abs(ecart(d, depart)) + Math.abs(ecart(r, retour));
  };
  const inconnu = (vol) => (retourChoisi(vol) ? 0 : 1);
  return parRetour(supposerRetours(vols.filter((vol) => vol.duree))).sort(
    (a, b) => a.prix - b.prix || tempsTotal(a) - tempsTotal(b) || inconnu(a) - inconnu(b) || loin(a) - loin(b),
  );
}

// Garde les vols qui valent leur prix : chaque vol plus cher que le précédent doit faire gagner assez de temps.
// "vols" va du moins cher au plus cher. "temps" donne le temps de trajet à comparer. "toujours" : un vol à garder même si l'heure gagnée coûte trop cher.
export function utiles(vols, { gainMin = 0, toujours = null, temps = tempsTotal } = {}) {
  const gardes = [];
  for (const vol of vols) {
    const avant = gardes.at(-1);
    const heures = avant && vol.duree ? (temps(avant) - temps(vol)) / 60 : 0;
    const plusRapide = heures > 0 && heures >= gainMin;
    const rentable = vol.prix - avant?.prix <= heures * PRIX_HEURE_MAX || vol === toujours;
    if (!avant || (plusRapide && rentable)) gardes.push(vol);
  }
  return gardes;
}

// Les voyages qui valent le coup, aller et retour ensemble. Un vol direct n'y est pas si l'heure gagnée coûte trop cher.
export const voyagesUtiles = (vols, ideal) => utiles(trier(vols, ideal), { gainMin: 2 * GAIN_MIN });

// Les allers de la réglette, du moins cher au plus rapide : chacun une seule fois, avec son retour le moins cher.
// "cran" est la place du meilleur compromis, qui garde le retour qui le rend meilleur.
export function allersUtiles(vols, ideal) {
  const voyages = voyagesUtiles(vols, ideal);
  if (!voyages.length) return { crans: [], cran: 0 };
  const memeAller = (a) => (b) => a.vols === b.vols && a.cle === b.cle;
  const crans = voyages.filter((voyage, i) => voyages.findIndex(memeAller(voyage)) === i);
  const mieux = meilleurCompromis(voyages);
  const cran = crans.findIndex(memeAller(mieux));
  crans[cran] = mieux;
  return { crans, cran };
}
