// Montre le vol choisi sur le globe, avec le temps de voyage écoulé.
import { etat, volAffiche } from './etat.js';
import { nomVille, position } from './lieux.js';
import { $, calme } from './page.js';
import { trajetDe } from './retour.js';
import { duree } from './textes.js';

let allerVers = null;
let total = 0; // durée du voyage, en minutes
let pauses = []; // les escales : { debut, fin, ville }

// Le globe et la carte du monde sont lourds : on les charge une fois que les prix sont affichés.
export async function demarrerGlobe() {
  const [{ creerGlobe }, { terre, pays }] = await Promise.all([
    import('./globe.js'),
    import('./monde.js'),
    document.fonts?.ready, // pour écrire les noms des villes
  ]);
  allerVers = creerGlobe($('#globe'), { terre, pays }, { calme, surTemps: horloge });
  tracer();
}

// Un retour encore inconnu laisse l'aller à l'écran.
export function tracer() {
  const vol = volAffiche() && (trajetDe(volAffiche(), etat.sens) ?? volAffiche());
  if (!vol) return;
  const { vols, correspondances } = vol;
  const ids = [vols[0].de, ...vols.map((v) => v.vers)];
  if (!allerVers || !ids.every(position)) return;
  let temps = 0;
  const etapes = vols.map((v, i) => {
    const etape = { debut: temps, duree: v.duree || 1 };
    temps += etape.duree + (correspondances[i]?.duree ?? 0);
    return etape;
  });
  const fin = (etape) => etape.debut + etape.duree;
  total = Math.max(vol.duree, fin(etapes.at(-1)));
  pauses = etapes
    .slice(1)
    .map((suivante, i) => ({ debut: fin(etapes[i]), fin: suivante.debut, ville: nomVille(ids[i + 1]) }));
  allerVers({ lieux: ids.map((id) => ({ ...position(id), nom: nomVille(id) })), etapes, minutes: total });
}

function horloge(minutes) {
  const pause = pauses.find((p) => minutes > p.debut && minutes < p.fin);
  const texte = `${pause ? `En escale à ${pause.ville}, ` : ''}${duree(minutes)} sur ${duree(total)}`;
  if ($('#horloge').textContent !== texte) $('#horloge').textContent = texte;
}
