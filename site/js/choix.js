// Au-delà de ce prix en euros, une heure gagnée ne vaut plus le coup.
const PRIX_HEURE_MAX = 100;

// Garde les vols qui valent leur prix : chaque vol plus cher que le précédent doit faire gagner assez de temps.
// "vols" va du moins cher au plus cher. "toujours" désigne un vol à garder quoi qu'il arrive.
export function utiles(vols, { gainMin = 0, toujours = null } = {}) {
  const gardes = [];
  for (const vol of vols) {
    const avant = gardes.at(-1);
    const heures = avant && vol.duree ? (avant.duree - vol.duree) / 60 : 0;
    const rentable = heures > 0 && heures >= gainMin && vol.prix - avant.prix <= heures * PRIX_HEURE_MAX;
    if (!avant || vol === toujours || rentable) gardes.push(vol);
  }
  return gardes;
}
