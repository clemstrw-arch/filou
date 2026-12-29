// Le vol retour. Google affiche le prix d'un aller avec le retour le moins cher, qui peut être bien plus long.
import { nomVille } from './lieux.js';
import { codeVol } from './offre.js';
import { duree, euros } from './textes.js';

const BIEN_PLUS_LONG = 5 * 60; // en minutes de plus que l'aller

// Les retours connus pour cet aller, du moins cher au plus rapide, avec le prix de tout l'aller-retour.
// L'aller a pu changer de prix depuis que les retours ont été cherchés : on garde l'écart entre les deux.
// "retours.choisi" est le numéro du retour compris dans le prix du vol : le moins cher, sauf si on en demande un autre.
export function retoursDe({ prix, retours }) {
  return (retours?.choix ?? []).map((retour) => ({ ...retour, prix: prix + retour.prix - retours.prix }));
}

export const retourChoisi = (vol) => retoursDe(vol)[vol.retours?.choisi ?? 0];

// Le même aller avec un autre retour : le prix change avec lui.
export function avecRetour(vol, i) {
  const retour = retoursDe(vol)[i];
  if (!retour) return vol;
  return { ...vol, prix: retour.prix, retours: { ...vol.retours, prix: vol.retours.choix[i].prix, choisi: i } };
}

// Pour un vol sans retour connu, on suppose celui du même aller à d'autres dates.
export function supposerRetours(vols) {
  const vus = new Map();
  for (const vol of vols) {
    const minutes = retourChoisi(vol)?.duree;
    const code = codeVol(vol.vols);
    if (code && minutes && !vus.has(code)) vus.set(code, minutes);
  }
  return vols.map((vol) =>
    retourChoisi(vol) || !vus.has(codeVol(vol.vols)) ? vol : { ...vol, retourSuppose: vus.get(codeVol(vol.vols)) },
  );
}

// Un même aller donne autant de voyages qu'il a de retours possibles.
export const parRetour = (vols) =>
  vols.flatMap((vol) => (vol.retours?.choix.length ? vol.retours.choix.map((_, i) => avecRetour(vol, i)) : [vol]));

// Le temps de trajet, aller et retour ensemble. Si on ne sait rien du retour, on le compte aussi long que l'aller.
export const tempsTotal = (vol) => vol.duree + (retourChoisi(vol)?.duree ?? vol.retourSuppose ?? vol.duree);

// "31 h 45", ou "≈ 31 h" si le retour est inconnu.
export const texteTotal = (vol) =>
  retourChoisi(vol)?.duree ? duree(tempsTotal(vol)) : `≈\u00a0${Math.round(tempsTotal(vol) / 60)}\u00a0h`;

export function texteTrajets(vol) {
  const retour = retourChoisi(vol);
  return `Aller ${duree(vol.duree)}, retour ${retour?.duree ? duree(retour.duree) : 'à vérifier'}`;
}

export const changeDeJour = (vols, i) => vols[i].arrivee?.slice(0, 10) !== vols[i + 1]?.depart?.slice(0, 10);

// Prévient si le retour compris dans le prix est bien plus long que l'aller. '' si tout va bien ou si on ne sait pas.
export function alerteRetour(vol) {
  const compris = retourChoisi(vol);
  const mieux = retoursDe(vol)[(vol.retours?.choisi ?? 0) + 1];
  if (!compris?.duree || !vol.duree || compris.duree - vol.duree < BIEN_PLUS_LONG) return '';
  const nuit = compris.correspondances.find((pause, i) => pause.nuit || changeDeJour(compris.vols, i));
  const ou = nuit ? `, avec une nuit à ${nomVille(nuit.id)}` : '';
  const autre = mieux ? ` Pour ${euros(mieux.prix - compris.prix)} de plus, il dure ${duree(mieux.duree)}.` : '';
  return `À ce prix, le retour dure ${duree(compris.duree)}${ou}.${autre}`;
}
