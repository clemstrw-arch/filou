// Le duel entre deux villes : un vol pour chacune, comparé point par point.
import { datesDe, ecart } from './dates.js';
import { reference } from './offre.js';
import { retourChoisi, trajetDe } from './retour.js';
import { duree, enumerer, euros } from './textes.js';

// Ce qui désigne un voyage précis : ses dates, son aller et son retour s'il est connu.
export const referenceDe = (vol) => reference(vol.cle, vol.vols, retourChoisi(vol)?.vols);

// Retrouve un voyage parmi ceux d'une ville. Si son retour a changé depuis, le même aller avec le retour le moins cher.
// "voyages" va du moins cher au plus cher.
export function retrouver(voyages, voulu) {
  const allerDe = (ref) => ref.split('.').slice(0, 2).join('.');
  return (
    voyages.find((vol) => referenceDe(vol) === voulu) ??
    voyages.find((vol) => allerDe(referenceDe(vol)) === allerDe(voulu))
  );
}

// Ce qu'il faut savoir d'un vol pour le comparer. "habituel" est la fourchette de prix habituelle, ou null. "nuitee" est
// le prix d'une nuit sur place par personne, ou null pour ne pas compter le logement. "sens" est le trajet comparé.
export function champion(vol, { habituel = null, nuitee = null, sens = 'aller' } = {}) {
  const nuits = nuitsSurPlace(vol);
  const logement = nuitee && nuitee * nuits;
  const moyenne = habituel && (habituel[0] + habituel[1]) / 2;
  return {
    ...vol,
    nuits,
    logement,
    sens,
    trajet: trajetDe(vol, sens)?.duree ?? null,
    total: vol.prix + (logement ?? 0),
    habituel,
    ecartHabituel: moyenne ? Math.round((vol.prix / moyenne - 1) * 100) : null,
  };
}

// Un vol pour Tokyo arrive le lendemain : la première nuit se passe dans l'avion.
function nuitsSurPlace({ cle, arrivee }) {
  const [depart, retour] = datesDe(cle);
  return ecart(arrivee?.slice(0, 10) ?? depart, retour);
}

// Pour chaque point, le plus petit nombre gagne.
const POINTS = {
  prix: { valeur: (vol) => vol.total, gain: (n) => `${euros(n)} de moins` },
  trajet: {
    valeur: (vol) => vol.trajet,
    gain: (n, sens) =>
      `${n < 60 ? `${n}\u00a0min` : duree(n)} de moins ${sens === 'retour' ? 'au retour' : "à l'aller"}`,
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
// "#duel=miami.tokyo", ou avec tous les choix : "#duel=miami_brickell.tokyo_shinjuku.airbnb.retour/VOL/VOL"
// "quartiers" et "vols" donnent le quartier et la référence du vol choisis dans chaque ville, ou rien.
// "logement" vaut "hotel", "airbnb" ou "aucun".
const LOGEMENTS = { hotel: '', airbnb: '.airbnb', aucun: '.sans-hotel' };

export function adresseDuel(villes, { logement, quartiers = [], sens, vols = [] }) {
  const cotes = villes.map((ville, cote) => (quartiers[cote] ? `${ville}_${quartiers[cote]}` : ville));
  const choisis = vols.some(Boolean) ? `/${vols[0] ?? ''}/${vols[1] ?? ''}` : '';
  return `#duel=${cotes.join('.')}${LOGEMENTS[logement]}${sens === 'retour' ? '.retour' : ''}${choisis}`;
}

// Les anciens liens pouvaient finir par ".sans-valise" ou ".direct" : on les ouvre sans en tenir compte.
const COTE = '([a-z-]+)(?:_([a-z-]+))?';
const DUEL = new RegExp(
  `^#duel=${COTE}\\.${COTE}(?:\\.sans-valise)?(\\.airbnb|\\.sans-hotel)?(\\.retour)?(?:\\.direct)?(?:/([\\w.-]*)/([\\w.-]*))?$`,
);

export function lireDuel(hash) {
  const trouve = DUEL.exec(hash);
  if (!trouve) return null;
  const [, ville1, quartier1, ville2, quartier2, fin = '', retour, vol1, vol2] = trouve;
  return {
    villes: [ville1, ville2],
    quartiers: [quartier1, quartier2],
    logement: Object.keys(LOGEMENTS).find((type) => LOGEMENTS[type] === fin),
    sens: retour ? 'retour' : 'aller',
    vols: [vol1 || undefined, vol2 || undefined],
  };
}
