// Le vol retour. Google affiche le prix d'un aller avec le retour le moins cher, qui peut être bien plus long.
import { nomVille } from './lieux.js';
import { duree, euros } from './textes.js';

const BIEN_PLUS_LONG = 5 * 60; // en minutes de plus que l'aller

// Les retours connus pour cet aller, du moins cher au plus rapide, avec le prix de tout l'aller-retour.
// L'aller a pu changer de prix depuis que les retours ont été cherchés : on garde l'écart entre les deux.
export function retoursDe({ prix, retours }) {
  return (retours?.choix ?? []).map((retour) => ({ ...retour, prix: prix + retour.prix - retours.prix }));
}

export const changeDeJour = (vols, i) => vols[i].arrivee?.slice(0, 10) !== vols[i + 1]?.depart?.slice(0, 10);

// Prévient si le retour compris dans le prix est bien plus long que l'aller. '' si tout va bien ou si on ne sait pas.
export function alerteRetour(vol) {
  const [compris, mieux] = retoursDe(vol);
  if (!compris?.duree || !vol.duree || compris.duree - vol.duree < BIEN_PLUS_LONG) return '';
  const nuit = compris.correspondances.find((pause, i) => pause.nuit || changeDeJour(compris.vols, i));
  const ou = nuit ? `, avec une nuit à ${nomVille(nuit.id)}` : '';
  const autre = mieux ? ` Pour ${euros(mieux.prix - compris.prix)} de plus, il dure ${duree(mieux.duree)}.` : '';
  return `À ce prix, le retour dure ${duree(compris.duree)}${ou}.${autre}`;
}
