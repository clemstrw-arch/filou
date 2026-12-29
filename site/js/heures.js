// Google donne chaque heure dans le fuseau de l'aéroport, sans dire lequel.
// L'aller part de Paris et le retour y arrive : avec les durées, on retrouve l'instant exact de chaque étape.
const PARIS = 'Europe/Paris';
const MINUTE = 60000;

const formats = {}; // un format par fuseau : les créer est lent

// Date et heure affichées dans un fuseau, au format "2027-07-15 20:50". Sans fuseau : celui de l'appareil.
export function lire(ms, fuseau) {
  formats[fuseau] ??= new Intl.DateTimeFormat('sv-SE', {
    timeZone: fuseau,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return formats[fuseau].format(ms).replace(',', '');
}

const commeUtc = (heure) => Date.parse(`${heure.replace(' ', 'T')}:00Z`);

// L'instant exact d'une heure locale. Le deuxième calcul corrige le premier autour d'un changement d'heure.
export function instant(local, fuseau) {
  const brut = commeUtc(local);
  const decalage = (ms) => commeUtc(lire(ms, fuseau)) - ms;
  return brut - decalage(brut - decalage(brut));
}

// Pour chaque vol : l'instant réel du décollage et de l'atterrissage, ou null s'il manque une donnée.
export function instants(vols, correspondances) {
  if (!vols?.length || !vols[0].depart) return [];
  let depart = instant(vols[0].depart, PARIS);
  return vols.map((vol, i) => {
    if (depart === null || !vol.duree) {
      depart = null;
      return { depart: null, arrivee: null };
    }
    const etape = { depart, arrivee: depart + vol.duree * MINUTE };
    const pause = correspondances?.[i]?.duree;
    depart = pause ? etape.arrivee + pause * MINUTE : null;
    return etape;
  });
}

// Pareil pour un retour, en remontant le temps depuis l'atterrissage à Paris.
export function instantsRetour(vols, correspondances) {
  if (!vols?.at(-1)?.arrivee) return [];
  const etapes = [];
  let arrivee = instant(vols.at(-1).arrivee, PARIS);
  for (let i = vols.length - 1; i >= 0; i--) {
    const depart = arrivee !== null && vols[i].duree ? arrivee - vols[i].duree * MINUTE : null;
    etapes.unshift({ depart, arrivee: depart === null ? null : arrivee });
    const pause = correspondances?.[i - 1]?.duree;
    arrivee = depart !== null && pause ? depart - pause * MINUTE : null;
  }
  return etapes;
}

// L'heure de la personne qui regarde, ou null si c'est la même que sur place.
// Un décalage impossible trahit une durée fausse : mieux vaut ne rien afficher.
export function chezToi(ms, local, fuseau) {
  if (ms === null || ms === undefined || !local) return null;
  const decalage = (commeUtc(local) - ms) / MINUTE;
  if (decalage % 15 || decalage < -12 * 60 || decalage > 14 * 60) return null;
  const ici = lire(ms, fuseau);
  return ici === local ? null : ici;
}
