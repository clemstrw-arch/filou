// Les bons plans vers les autres villes.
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
    plans.map(carte).join('') ||
    '<p class="vide">Pas encore de bon plan ailleurs. Une recherche part chaque matin.</p>';
  boite.scrollTo({ left: 0 });
  retirerImagesCassees(boite);
}

function carte(plan) {
  const vol = [escales(plan.escales), duree(plan.duree), plan.compagnie].filter(Boolean).join(', ');
  const image = `<img src="${echapper(plan.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
  const moyen = euros(plan.prixMoyen);
  const contenu = `
    ${plan.image ? image : ''}
    <span class="somme">${euros(plan.prix)}${plan.prixMoyen ? `<s aria-label="prix moyen ${moyen}">${moyen}</s>` : ''}</span>
    ${plan.remise ? `<span class="remise">−${plan.remise} %</span>` : ''}
    <h3>${echapper(plan.ville)}</h3>
    <p>${echapper(plan.pays)}<br>${dateCourte(plan.depart)} au ${dateCourte(plan.retour)}<br>${echapper(vol)}</p>`;
  if (!plan.lien) return `<div class="carte">${contenu}</div>`;
  return `<a class="carte" href="${echapper(plan.lien)}" target="_blank" rel="noopener noreferrer">${contenu}</a>`;
}
