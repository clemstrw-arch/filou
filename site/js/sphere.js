// Géométrie du globe. Un point est un vecteur [x, y, z] de longueur 1 : z va vers la personne qui regarde.
export const RAD = Math.PI / 180;
const BORD_MAX = 4 * RAD; // un bord plus long est coupé en morceaux

export const vers3d = (lat, lon) => [
  Math.cos(lat * RAD) * Math.sin(lon * RAD),
  Math.sin(lat * RAD),
  Math.cos(lat * RAD) * Math.cos(lon * RAD),
];

const produit = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, produit(a, b))));

// Le point à la fraction t du chemin le plus court entre a et b.
export function entre(a, b, t) {
  const w = angle(a, b);
  if (w < 1e-6) return a;
  const ka = Math.sin((1 - t) * w) / Math.sin(w);
  const kb = Math.sin(t * w) / Math.sin(w);
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
}

// Prépare un contour de monde.js : les longs bords suivent la courbure de la Terre,
// et tous les points tournent dans le sens des aiguilles d'une montre.
export function contour(plat) {
  const coins = [];
  for (let i = 0; i < plat.length; i += 2) coins.push(vers3d(plat[i + 1] / 10, plat[i] / 10));

  const points = coins.flatMap((coin, i) => {
    const suivant = coins[(i + 1) % coins.length];
    const morceaux = Math.max(1, Math.ceil(angle(coin, suivant) / BORD_MAX));
    return Array.from({ length: morceaux }, (_, k) => entre(coin, suivant, k / morceaux));
  });

  const aire = [0, 0, 0];
  const centre = [0, 0, 0];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    aire[0] += p[1] * q[2] - p[2] * q[1];
    aire[1] += p[2] * q[0] - p[0] * q[2];
    aire[2] += p[0] * q[1] - p[1] * q[0];
    for (let k = 0; k < 3; k++) centre[k] += p[k];
  });
  if (produit(aire, centre) > 0) points.reverse();
  return Float32Array.from(points.flat());
}

// Coupe un contour à l'horizon. Renvoie les morceaux visibles : { pts: [x, y, ...], entree, sortie },
// avec les angles où le contour apparaît et disparaît. Sans angles, il est visible en entier.
export function decouper(plat, tourner) {
  const points = [];
  for (let i = 0; i < plat.length; i += 3) points.push(tourner(plat[i], plat[i + 1], plat[i + 2]));
  const visible = (p) => p[2] > 0;

  // On part d'un point caché : chaque morceau commence alors par une entrée et finit par une sortie.
  const cache = points.findIndex((p) => !visible(p));
  if (cache < 0) return [{ pts: points.flatMap(([x, y]) => [x, y]) }];

  const morceaux = [];
  let morceau = null;
  for (let k = 0; k < points.length; k++) {
    const a = points[(cache + k) % points.length];
    const b = points[(cache + k + 1) % points.length];
    if (visible(a) !== visible(b)) {
      const r = a[2] / (a[2] - b[2]);
      const bord = Math.atan2(a[1] + (b[1] - a[1]) * r, a[0] + (b[0] - a[0]) * r);
      const horizon = [Math.cos(bord), Math.sin(bord)];
      if (visible(b)) {
        morceau = { pts: horizon, entree: bord };
      } else {
        morceau.pts.push(...horizon);
        morceau.sortie = bord;
        morceaux.push(morceau);
        morceau = null;
      }
    }
    if (morceau && visible(b)) morceau.pts.push(b[0], b[1]);
  }
  return morceaux;
}
