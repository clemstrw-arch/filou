// Le duel entre deux villes : un vol pour chacune, comparé point par point.
import { compromis, trier } from './choix.js';
import { datesDe, ecart } from './dates.js';
import { retourChoisi, tempsTotal } from './retour.js';
import { duree, enumerer, euros } from './textes.js';
import { prixValise } from './valise.js';

// Le vol qui représente une ville : le meilleur compromis entre le prix et le temps de trajet.
// "habituel" donne la fourchette de prix habituelle d'un vol, ou null. "nuitee" est le prix d'une nuit sur place
// par personne, ou null pour ne pas compter le logement.
export function champion(vols, { avecValise, ideal, habituel, nuitee = null }) {
  const comptes = trier(vols, ideal).map((vol) => {
    const soute = avecValise ? prixValise(vol) : 0;
    return { ...vol, soute, total: vol.prix + (soute ?? 0) };
  });
  if (!comptes.length) return null;
  const meilleur = (liste, prix) => {
    const cout = (vol) => compromis(prix(vol), tempsTotal(vol));
    return liste.reduce((mieux, autre) => (cout(autre) < cout(mieux) ? autre : mieux));
  };
  // Un vol dont on ne connaît pas le prix de la valise semblerait moins cher qu'il ne l'est : on le met de côté, et
  // "ecarte" le signale s'il aurait gagné sans la valise.
  const surs = comptes.filter((vol) => vol.soute !== null);
  const vol = meilleur(surs.length ? surs : comptes, ({ total }) => total);
  const sansValise = meilleur(comptes, ({ prix }) => prix);
  const fourchette = habituel(vol);
  const moyenne = fourchette && (fourchette[0] + fourchette[1]) / 2;
  const nuits = nuitsSurPlace(vol);
  const logement = nuitee && nuitee * nuits;
  return {
    ...vol,
    nuits,
    logement,
    trajet: tempsTotal(vol),
    trajetSuppose: !retourChoisi(vol),
    total: vol.total + (logement ?? 0),
    ecarte: sansValise.soute === null && sansValise !== vol ? sansValise : null,
    habituel: fourchette,
    ecartHabituel: moyenne ? Math.round((vol.prix / moyenne - 1) * 100) : null,
  };
}

// Un vol pour Tokyo arrive le lendemain : la première nuit se passe dans l'avion.
function nuitsSurPlace({ cle, arrivee }) {
  const [depart, retour] = datesDe(cle);
  return ecart(arrivee?.slice(0, 10) ?? depart, retour);
}

// Pour chaque point, le plus petit nombre gagne. "suppose" : un des deux retours n'est pas connu.
const POINTS = {
  prix: { valeur: (vol) => vol.total, gain: (n) => `${euros(n)} de moins` },
  trajet: {
    valeur: (vol) => vol.trajet,
    gain: (n, suppose) =>
      suppose ? 'sans doute moins de trajet' : `${n < 60 ? `${n}\u00a0min` : duree(n)} de trajet en moins`,
  },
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
  const { gagnants, score, vainqueur } = comparer(...vols);
  const suppose = vols.some((vol) => vol.trajetSuppose);
  const gains = [0, 1].map((cote) => {
    const gagnes = Object.entries(POINTS).filter(([nom]) => gagnants[nom] === cote);
    return enumerer(gagnes.map(([, { valeur, gain }]) => gain(valeur(vols[1 - cote]) - valeur(vols[cote]), suppose)));
  });
  if (vainqueur === null) {
    const detail = [0, 1].filter((cote) => gains[cote]).map((cote) => `${noms[cote]}\u00a0: ${gains[cote]}.`);
    return { titre: 'Égalité', raison: detail.join(' ') || 'Rien ne les sépare.' };
  }
  const perdant = 1 - vainqueur;
  const reste = gains[perdant] ? ` ${noms[perdant]} garde un avantage\u00a0: ${gains[perdant]}.` : '';
  return {
    titre: `${noms[vainqueur]} gagne ${score[vainqueur]} à ${score[perdant]}`,
    raison: `${gains[vainqueur][0].toUpperCase()}${gains[vainqueur].slice(1)}.${reste}`,
  };
}

// ---------- L'adresse d'un duel sur Filou ----------
// "#duel=miami.tokyo", ou avec tous les choix : "#duel=miami_brickell.tokyo_shinjuku.sans-valise.airbnb"
// "quartiers" donne le quartier de chaque ville, ou rien. "logement" vaut "hotel", "airbnb" ou "aucun".
const LOGEMENTS = { hotel: '', airbnb: '.airbnb', aucun: '.sans-hotel' };

export function adresseDuel(villes, { valise, logement, quartiers = [] }) {
  const cotes = villes.map((ville, cote) => (quartiers[cote] ? `${ville}_${quartiers[cote]}` : ville));
  return `#duel=${cotes.join('.')}${valise ? '' : '.sans-valise'}${LOGEMENTS[logement]}`;
}

export function lireDuel(hash) {
  const cote = '([a-z-]+)(?:_([a-z-]+))?';
  const trouve = new RegExp(`^#duel=${cote}\\.${cote}(\\.sans-valise)?(\\.airbnb|\\.sans-hotel)?$`).exec(hash);
  if (!trouve) return null;
  const [, ville1, quartier1, ville2, quartier2, sansValise, fin = ''] = trouve;
  const logement = Object.keys(LOGEMENTS).find((type) => LOGEMENTS[type] === fin);
  return { villes: [ville1, ville2], quartiers: [quartier1, quartier2], valise: !sansValise, logement };
}
