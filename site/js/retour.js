// Le vol retour. Google affiche le prix d'un aller avec le retour le moins cher, qui peut être bien plus long.
import { nomVille } from './lieux.js';
import { codeVol, reference } from './offre.js';
import { duree, euros } from './textes.js';

const BIEN_PLUS_LONG = 5 * 60; // en minutes de plus que l'aller

// Les retours connus pour cet aller, du moins cher au plus rapide, avec le prix de tout l'aller-retour.
// L'aller a pu changer de prix depuis que les retours ont été cherchés : on garde l'écart entre les deux.
// "retours.choisi" est le numéro du retour compris dans le prix du vol : le moins cher, sauf si on en demande un autre.
export function retoursDe({ prix, retours }) {
  return (retours?.choix ?? []).map((retour) => ({ ...retour, prix: prix + retour.prix - retours.prix }));
}

export const retourChoisi = (vol) => retoursDe(vol)[vol.retours?.choisi ?? 0];

// Ce qui désigne un voyage précis : ses dates, son aller et son retour s'il est connu.
export const referenceDe = (vol) => reference(vol.cle, vol.vols, retourChoisi(vol)?.vols);
const allerDe = (ref) => ref.split('.').slice(0, 2).join('.');

// La place du même aller dans une liste de vols, ou -1.
export const trouverAller = (vols, ref) => vols.findIndex((vol) => allerDe(referenceDe(vol)) === allerDe(ref));

// Retrouve un voyage parmi des vols. Si son retour n'existe plus, le même aller avec le retour le moins cher.
// undefined si l'aller a disparu.
export function retrouver(vols, ref) {
  const vol = vols[trouverAller(vols, ref)];
  if (!vol) return undefined;
  const i = retoursDe(vol).findIndex((_, n) => referenceDe(avecRetour(vol, n)) === ref);
  return avecRetour(vol, Math.max(0, i));
}

// Le même aller avec un autre retour : le prix change avec lui.
export function avecRetour(vol, i) {
  const retour = retoursDe(vol)[i];
  if (!retour) return vol;
  return { ...vol, prix: retour.prix, retours: { ...vol.retours, prix: vol.retours.choix[i].prix, choisi: i } };
}

// Les vols de mêmes dates, du moins cher au plus cher. Google annonce parfois un prix qu'aucun retour ne permet :
// si les retours sont connus, on compte le moins cher.
export const auVraiPrix = (options = []) => options.map((vol) => avecRetour(vol, 0)).sort((a, b) => a.prix - b.prix);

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

// Le vol d'un seul sens, 'aller' ou 'retour'. undefined si le retour n'est pas encore connu.
export const trajetDe = (vol, sens) => (sens === 'retour' ? retourChoisi(vol) : vol);
export const texteDuree = (vol, sens) => duree(trajetDe(vol, sens)?.duree) || 'à vérifier';
export const texteTrajets = (vol) => `Aller ${texteDuree(vol, 'aller')}, retour ${texteDuree(vol, 'retour')}`;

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
