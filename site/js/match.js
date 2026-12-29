// Le duel entre deux villes : un vol pour chacune, comparé point par point.
import { trier } from './choix.js';
import { datesDe, ecart } from './dates.js';
import { retourChoisi, trajetDe } from './retour.js';
import { duree, enumerer, euros } from './textes.js';
import { prixValise } from './valise.js';

// Direct dans les deux sens. Tant que le retour n'est pas connu, on se fie à l'aller.
const estDirect = (vol) => vol.escales === 0 && !retourChoisi(vol)?.escales;

// Le vol qui représente une ville : le moins cher, valise comprise. Avec "direct", le moins cher sans escale s'il existe.
// "habituel" donne la fourchette de prix habituelle d'un vol, ou null. "nuitee" est le prix d'une nuit sur place
// par personne, ou null pour ne pas compter le logement. "sens" est le trajet comparé : 'aller' ou 'retour'.
export function champion(vols, { avecValise, ideal, habituel, nuitee = null, sens = 'aller', direct = false }) {
  const voyages = trier(vols, ideal);
  const directs = direct ? voyages.filter(estDirect) : [];
  const comptes = (directs.length ? directs : voyages).map((vol) => {
    const soute = avecValise ? prixValise(vol) : 0;
    return { ...vol, soute, billet: vol.prix + (soute ?? 0) };
  });
  if (!comptes.length) return null;
  // Un vol dont on ne connaît pas le prix de la valise semblerait moins cher qu'il ne l'est : on le met de côté.
  // "ecarte" le signale s'il aurait gagné sans la valise, avec "marge", le prix de valise jusqu'où il gagne quand même.
  const surs = comptes.filter((vol) => vol.soute !== null);
  const vol = (surs.length ? surs : comptes).reduce((mieux, autre) => (autre.billet < mieux.billet ? autre : mieux));
  const [sansValise] = comptes;
  const marge = vol.billet - sansValise.prix;
  const fourchette = habituel(vol);
  const moyenne = fourchette && (fourchette[0] + fourchette[1]) / 2;
  const nuits = nuitsSurPlace(vol);
  const logement = nuitee && nuitee * nuits;
  return {
    ...vol,
    nuits,
    logement,
    sens,
    trajet: trajetDe(vol, sens)?.duree ?? null,
    sansEscale: estDirect(vol),
    total: vol.billet + (logement ?? 0),
    ecarte: sansValise.soute === null && marge > 0 ? { ...sansValise, marge } : null,
    habituel: fourchette,
    ecartHabituel: moyenne ? Math.round((vol.prix / moyenne - 1) * 100) : null,
  };
}

// Ce qui change si on prend "autre" à la place de "vol" : le prix, valise comprise, et le temps de trajet en minutes
// (null s'il manque un retour). null si c'est le même vol.
export function changement(vol, autre) {
  if (vol.cle === autre.cle && vol.vols === autre.vols) return null;
  const minutes = vol.trajet === null || autre.trajet === null ? null : autre.trajet - vol.trajet;
  return { prix: autre.billet - vol.billet, minutes, cle: autre.cle };
}

// "4 h 30 de moins à l'aller"
export function texteEcart(minutes, sens) {
  const ou = sens === 'retour' ? 'au retour' : "à l'aller";
  const n = Math.abs(minutes);
  if (!n) return `même durée ${ou}`;
  return `${n < 60 ? `${n}\u00a0min` : duree(n)} de ${minutes < 0 ? 'moins' : 'plus'} ${ou}`;
}

// Un vol pour Tokyo arrive le lendemain : la première nuit se passe dans l'avion.
function nuitsSurPlace({ cle, arrivee }) {
  const [depart, retour] = datesDe(cle);
  return ecart(arrivee?.slice(0, 10) ?? depart, retour);
}

// Pour chaque point, le plus petit nombre gagne.
const POINTS = {
  prix: { valeur: (vol) => vol.total, gain: (n) => `${euros(n)} de moins` },
  trajet: { valeur: (vol) => vol.trajet, gain: (n, sens) => texteEcart(-n, sens) },
  affaire: { valeur: (vol) => vol.ecartHabituel, gain: () => 'une meilleure affaire' },
};

// Compare deux vols. "gagnants" donne 0, 1 ou null (égalité ou inconnu) pour chaque point.
export function comparer(a, b) {
  const gagnants = {};
  for (const [nom, { valeur }] of Object.entries(POINTS)) {
    const [x, y] = [valeur(a), valeur(b)];
    gagnants[nom] = x == null || y == null || x === y ? null : Number(y < x);
  }
  const score = [0, 1].map((cote) => Object.values(gagnants).filter((g) => g === cote).length);
  return { gagnants, score, vainqueur: score[0] === score[1] ? null : Number(score[1] > score[0]) };
}

// Le résultat en une ou deux phrases.
export function resultat(vols, noms) {
  const { gagnants, vainqueur } = comparer(...vols);
  const gains = [0, 1].map((cote) => {
    const gagnes = Object.entries(POINTS).filter(([nom]) => gagnants[nom] === cote);
    return enumerer(
      gagnes.map(([, { valeur, gain }]) => gain(valeur(vols[1 - cote]) - valeur(vols[cote]), vols[0].sens)),
    );
  });
  if (vainqueur === null) {
    const detail = [0, 1].filter((cote) => gains[cote]).map((cote) => `${noms[cote]}\u00a0: ${gains[cote]}.`);
    return { titre: 'Égalité', raison: detail.join(' ') || 'Rien ne les sépare.' };
  }
  const perdant = 1 - vainqueur;
  const reste = gains[perdant] ? ` ${noms[perdant]} garde un avantage\u00a0: ${gains[perdant]}.` : '';
  return {
    titre: `${noms[vainqueur]} gagne`,
    raison: `${gains[vainqueur][0].toUpperCase()}${gains[vainqueur].slice(1)}.${reste}`,
  };
}

// ---------- L'adresse d'un duel sur Filou ----------
// "#duel=miami.tokyo", ou avec tous les choix : "#duel=miami_brickell.tokyo_shinjuku.sans-valise.airbnb.retour.direct"
// "quartiers" donne le quartier de chaque ville, ou rien. "logement" vaut "hotel", "airbnb" ou "aucun".
const LOGEMENTS = { hotel: '', airbnb: '.airbnb', aucun: '.sans-hotel' };

export function adresseDuel(villes, { valise, logement, quartiers = [], sens, direct }) {
  const cotes = villes.map((ville, cote) => (quartiers[cote] ? `${ville}_${quartiers[cote]}` : ville));
  const choix = [!valise && '.sans-valise', LOGEMENTS[logement], sens === 'retour' && '.retour', direct && '.direct'];
  return `#duel=${cotes.join('.')}${choix.filter(Boolean).join('')}`;
}

export function lireDuel(hash) {
  const cote = '([a-z-]+)(?:_([a-z-]+))?';
  const choix = '(\\.sans-valise)?(\\.airbnb|\\.sans-hotel)?(\\.retour)?(\\.direct)?';
  const trouve = new RegExp(`^#duel=${cote}\\.${cote}${choix}$`).exec(hash);
  if (!trouve) return null;
  const [, ville1, quartier1, ville2, quartier2, sansValise, fin = '', retour, direct] = trouve;
  return {
    villes: [ville1, ville2],
    quartiers: [quartier1, quartier2],
    valise: !sansValise,
    logement: Object.keys(LOGEMENTS).find((type) => LOGEMENTS[type] === fin),
    sens: retour ? 'retour' : 'aller',
    direct: Boolean(direct),
  };
}
