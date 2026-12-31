// Les bons plans vers les autres villes.
import { parVille } from './choix.js';
import { etat } from './etat.js';
import { $, retirerImagesCassees } from './page.js';
import { dateCourte, duree, echapper, escales, euros } from './textes.js';

const TRIS = {
  prix: (a, b) => a.prix - b.prix,
  remise: (a, b) => (b.remise ?? 0) - (a.remise ?? 0),
};

export function montrerAilleurs(tri) {
  const boite = $('#cartes');
  const plans = [...etat.donnees.ailleurs].sort(TRIS[tri]);
  boite.innerHTML =
    parVille(plans).map(carte).join('') ||
    '<p class="vide">Pas encore de bon plan ailleurs. Une recherche part chaque matin.</p>';
  boite.scrollTo({ left: 0 });
  retirerImagesCassees(boite);
}

const lien = (plan, classe, texte, description) =>
  plan.lien
    ? `<a class="${classe}" href="${echapper(plan.lien)}" target="_blank" rel="noopener noreferrer" aria-label="${echapper(description)}">${texte}</a>`
    : '';

// Une ville : son meilleur plan en grand, et ses autres dates en dessous.
function carte([plan, ...autres]) {
  const vol = [escales(plan.escales), duree(plan.duree), plan.compagnie].filter(Boolean).join(', ');
  const image = `<img src="${echapper(plan.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
  const moyen = euros(plan.prixMoyen);
  const date = (autre) =>
    lien(
      autre,
      'date',
      `${dateCourte(autre.depart)} <b>${euros(autre.prix)}</b>`,
      `${plan.ville}, du ${dateCourte(autre.depart)} au ${dateCourte(autre.retour)}, ${euros(autre.prix)}`,
    );
  const dates = autres.sort((a, b) => a.depart.localeCompare(b.depart)).map(date);
  return `<article class="carte">
    ${plan.image ? image : ''}
    <span class="somme">${euros(plan.prix)}${plan.prixMoyen > plan.prix ? `<s aria-label="prix moyen ${moyen}">${moyen}</s>` : ''}</span>
    ${plan.remise ? `<span class="remise">−${plan.remise} %</span>` : ''}
    <h3>${echapper(plan.ville)}</h3>
    <p>${echapper(plan.pays)}<br>${dateCourte(plan.depart)} au ${dateCourte(plan.retour)}<br>${echapper(vol)}</p>
    ${lien(plan, 'offre', '', `Voir l'offre pour ${plan.ville}`)}
    <div class="autres">${dates.join('')}</div>
  </article>`;
}
