// Ce que la page affiche en ce moment. Tous les morceaux du site lisent cet état.
import { cle } from './dates.js';

export const etat = {
  donnees: null, // le contenu de data/deals.json
  ville: null, // identifiant de la destination affichée
  crans: [], // les vols de la réglette, du moins cher au plus rapide
  cran: 0, // position de la réglette
  dates: null, // clé "départ_retour" choisie dans le calendrier
};

export const destination = () => etat.donnees.destinations[etat.ville];
export const volAffiche = () => etat.crans[etat.cran];

export function datesIdeales() {
  const { depart, retour } = destination().ideal ?? etat.donnees.reglages.ideal;
  return cle(depart, retour);
}

// Les vols connus pour des dates, du moins cher au plus cher.
export function offres(cle) {
  const { options = [], lien, vu, habituel } = destination().paires[cle] ?? {};
  return options.map((vol) => ({ ...vol, cle, lien, vu, habituel }));
}
export const toutesLesOffres = () => Object.keys(destination().paires).flatMap(offres);
