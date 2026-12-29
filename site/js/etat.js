// Ce que la page affiche en ce moment. Tous les morceaux du site lisent cet état.
import { cle } from './dates.js';
import { avecRetour } from './retour.js';

export const etat = {
  donnees: null, // le contenu de data/deals.json
  ville: null, // identifiant de la destination affichée
  crans: [], // les allers de la réglette, du moins cher au plus rapide, chacun avec le retour choisi
  cran: 0, // l'aller choisi
  sens: 'aller', // ce que montrent la réglette, le globe et le détail : 'aller' ou 'retour'
  dates: null, // clé "départ_retour" choisie dans le calendrier
};

export const destination = () => etat.donnees.destinations[etat.ville];
export const volAffiche = () => etat.crans[etat.cran];

// Les fonctions suivantes parlent de la ville affichée, sauf si on leur en donne une autre.
export function datesIdeales(ville = destination()) {
  const { depart, retour } = ville.ideal ?? etat.donnees.reglages.ideal;
  return cle(depart, retour);
}

// Les vols connus pour des dates, du moins cher au plus cher. Google annonce parfois un prix qu'aucun retour ne permet :
// si les retours sont connus, on compte le moins cher.
export function offres(cle, ville = destination()) {
  const { options = [], lien, vu, habituel } = ville.paires[cle] ?? {};
  return options.map((vol) => avecRetour({ ...vol, cle, lien, vu, habituel }, 0)).sort((a, b) => a.prix - b.prix);
}
export const toutesLesOffres = (ville = destination()) =>
  Object.keys(ville.paires).flatMap((cle) => offres(cle, ville));
