// Ce que la page affiche en ce moment. Tous les morceaux du site lisent cet état.
import { allersUtiles } from './choix.js';
import { cle } from './dates.js';
import { auVraiPrix } from './retour.js';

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

// Les vols connus pour des dates, du moins cher au plus cher.
export function offres(cle, ville = destination()) {
  const { options, lien, vu, habituel } = ville.paires[cle] ?? {};
  return auVraiPrix(options).map((vol) => ({ ...vol, cle, lien, vu, habituel }));
}

// Les prix ne changent pas pendant la visite : chaque ville n'est calculée qu'une fois.
function uneFois(calculer) {
  const connus = new Map();
  return (ville = destination()) => {
    if (!connus.has(ville)) connus.set(ville, calculer(ville));
    return connus.get(ville);
  };
}
export const toutesLesOffres = uneFois((ville) => Object.keys(ville.paires).flatMap((cle) => offres(cle, ville)));
// Les vols de la réglette, du moins cher au plus rapide.
export const allersDe = uneFois((ville) => allersUtiles(toutesLesOffres(ville), datesIdeales(ville)));
