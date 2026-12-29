// Google donne chaque heure dans le fuseau de l'aéroport, sans dire lequel.
// Tous les vols partent de Paris : en ajoutant les durées, on retrouve l'instant exact de chaque étape.
const DEPART = 'Europe/Paris';
const MINUTE = 60000;

const formats = {};
// Date et heure affichées dans un fuseau, au format "2027-07-15 20:50". Sans fuseau : celui de l'appareil.
export function lire(ms, fuseau) {
  formats[fuseau] ??= new Intl.DateTimeFormat('sv-SE', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return formats[fuseau].format(ms).replace(',', '');
}
const commeUtc = (texte) => Date.parse(`${texte.replace(' ', 'T')}:00Z`);

export function instant(local, fuseau) {
  const brut = commeUtc(local);
  const premier = brut - (commeUtc(lire(brut, fuseau)) - brut);
  return brut - (commeUtc(lire(premier, fuseau)) - premier);
}

// Pour chaque vol : l'instant réel du décollage et de l'atterrissage, ou null s'il manque une donnée.
export function instants(vols, correspondances) {
  if (!vols?.length || !vols[0].depart) return [];
  let t = instant(vols[0].depart, DEPART);
  return vols.map((v, i) => {
    if (t === null || !v.duree) { t = null; return { depart: null, arrivee: null }; }
    const depart = t; const arrivee = t + v.duree * MINUTE;
    const pause = correspondances?.[i]?.duree;
    t = pause ? arrivee + pause * MINUTE : null;
    return { depart, arrivee };
  });
}

// L'heure de la personne qui regarde, ou null si c'est la même que sur place.
// Un décalage impossible trahit une durée fausse : mieux vaut ne rien afficher.
export function chezToi(ms, local, fuseau) {
  if (ms === null || ms === undefined || !local) return null;
  const decalage = (commeUtc(local) - ms) / MINUTE;
  if (decalage % 15 || decalage < -720 || decalage > 840) return null;
  const ici = lire(ms, fuseau);
  return ici === local ? null : ici;
}
