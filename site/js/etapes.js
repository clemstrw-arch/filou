// "Comment ça marche", écrit à partir des vrais réglages.
import { etat } from './etat.js';
import { $ } from './page.js';
import { dateCourte, echapper, euros } from './textes.js';

const LOUPE = '<circle cx="21" cy="21" r="14"/><path d="M32 32l12 12M21 13v16M13 21h16"/>';
const BARRES = '<path d="M6 40V26M18 40V14M30 40V22M42 40V8"/>';
const CLOCHE = '<path d="M10 34c4-4 3-8 3-14a11 11 0 0122 0c0 6-1 10 3 14zM20 41c2 3 6 3 8 0"/>';

const enumerer = (mots) => (mots.length > 1 ? `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}` : mots[0]);
const sejour = ({ nuits: { min, max } }) => `${min === max ? min : `${min} à ${max}`} nuits`;

export function montrerEtapes() {
  const { fenetre, remiseMin } = etat.donnees.reglages;
  const villes = Object.values(etat.donnees.destinations);
  const memeSejour = new Set(villes.map(sejour)).size === 1;
  const noms = enumerer(villes.map((v) => (memeSejour ? v.nom : `${v.nom} (${sejour(v)})`)));
  const seuils = enumerer(villes.map((v) => `${euros(v.seuil)} pour ${v.nom}`));
  const dates = `du ${dateCourte(fenetre.debut)} au ${dateCourte(fenetre.fin)}`;

  const etapes = [
    [
      LOUPE,
      'Je scanne deux fois par jour',
      `Google Flights, de Paris vers ${noms}, ${dates}${memeSejour ? `, pour ${sejour(villes[0])}` : ''}.`,
    ],
    [
      BARRES,
      'Je compare prix et durée',
      'Tes dates et les meilleurs prix sont revérifiés tous les deux jours. Les autres dates passent à tour de rôle.',
    ],
    [
      CLOCHE,
      'Je te préviens',
      `Un message Discord quand un prix passe sous le seuil : ${seuils}. Aussi quand une autre ville perd ${remiseMin} %.`,
    ],
  ];
  $('#etapes').innerHTML = etapes
    .map(
      ([icone, titre, texte]) => `<li>
        <svg viewBox="0 0 50 50" aria-hidden="true">${icone}</svg>
        <div><h3>${titre}</h3><p>${echapper(texte)}</p></div>
      </li>`,
    )
    .join('');
}
