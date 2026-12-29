// Où dormir : un hôtel ou un Airbnb, dans un quartier de chaque ville.
import { depuis, echapper, euros } from './textes.js';

// "aucun" ne compte que le vol.
export const TYPES = {
  hotel: {
    nom: 'hôtel',
    titre: 'Quels hôtels ?',
    page: 'Voir sur Google Hotels',
    choix: 'hôtels 3 et 4 étoiles notés 4/5 ou plus, taxes comprises',
  },
  airbnb: {
    nom: 'Airbnb',
    titre: 'Quels Airbnb ?',
    page: 'Voir sur Airbnb',
    choix: 'logements entiers notés 4,5/5 ou plus, frais compris',
  },
};

// Les quartiers d'une ville dont on connaît le prix pour ce type de logement.
export const quartiersConnus = ({ quartiers = [] }, type) => quartiers.filter((q) => q[type]?.nuit);

// Le quartier choisi, sinon le moins cher.
export function quartierRetenu(ville, type, choisi) {
  const connus = quartiersConnus(ville, type);
  const moinsCher = (a, b) => (b[type].nuit < a[type].nuit ? b : a);
  return connus.find(({ id }) => id === choisi) ?? (connus.length ? connus.reduce(moinsCher) : null);
}

const lienExterne = (url, texte) =>
  url ? `<a href="${echapper(url)}" target="_blank" rel="noopener noreferrer">${echapper(texte)}</a>` : echapper(texte);

// D'où vient le prix d'une nuit : trois logements autour du prix retenu.
export function exemples(quartier, type) {
  const { exemples: liste, page } = quartier[type];
  const lignes = liste.map(
    ({ nom, note, nuit, lien }) =>
      `<li>${lienExterne(lien, nom)}<small>${euros(nuit)} la nuit, noté ${String(note).replace('.', ',')}/5</small></li>`,
  );
  const suite = page ? `<p>${lienExterne(page, TYPES[type].page)}</p>` : '';
  return `<div><h4>${echapper(quartier.nom)}</h4><ul>${lignes.join('')}</ul>${suite}</div>`;
}

export const methode = (type, vu) =>
  `Filou prend un prix bas mais facile à trouver\u00a0: un quart des logements du quartier sont moins chers. ` +
  `Il regarde les ${TYPES[type].choix}. Prix par personne, vérifiés ${depuis(vu)}.`;
