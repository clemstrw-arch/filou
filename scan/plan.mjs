// Décide quoi chercher : le quota gratuit ne permet pas de tout vérifier chaque jour.
import { ajouter, ecart } from './dates.mjs';

export const cle = (depart, retour) => `${depart}_${retour}`;

// Tous les allers-retours possibles dans la fenêtre.
export function paires({ fenetre, nuits }) {
  const liste = [];
  for (let d = fenetre.debut; ecart(d, fenetre.fin) >= nuits.min; d = ajouter(d, 1)) {
    for (let n = nuits.min; n <= nuits.max; n++) {
      const r = ajouter(d, n);
      if (r > fenetre.fin) break;
      liste.push({ cle: cle(d, r), depart: d, retour: r, nuits: n });
    }
  }
  return liste;
}

// Découpe les départs en petites fenêtres dont tous les séjours tiennent avant la date de fin.
export function fenetresDeals({ fenetre, nuits }, jour) {
  const sorties = [];
  const dernier = ajouter(fenetre.fin, -nuits.min);
  for (let a = fenetre.debut; a <= dernier; a = ajouter(a, 3)) {
    const b = [ajouter(a, 2), dernier].sort()[0];
    const max = Math.min(nuits.max, ecart(b, fenetre.fin));
    if (b <= jour) continue;
    sorties.push({ debut: a > jour ? a : ajouter(jour, 1), fin: b, min: nuits.min, max });
  }
  return sorties;
}

// Combien de recherches ce scan peut dépenser sans vider le quota avant son renouvellement.
// "demande" permet de lancer à la main un scan plus gros, par exemple pour remplir le calendrier.
export function budget(compte, config, jour, demande = 0) {
  const parHeure = (compte.account_rate_limit_per_hour ?? Infinity) - (compte.this_hour_searches ?? 0);
  const reste = Math.max(0, Math.min(compte.total_searches_left ?? compte.plan_searches_left ?? 0, parHeure));
  if (demande > 0) return Math.min(demande, reste);
  const finDeMois = ajouter(jour.slice(0, 8) + '01', 32).slice(0, 8) + '01';
  const renouvellement = compte.plan_renewal_date || finDeMois;
  const jours = Math.max(1, ecart(jour, renouvellement));
  const quota = compte.total_searches_left ?? compte.plan_searches_left ?? 0;
  const parScan = Math.floor(quota / (jours * config.scansParJour));
  // S'il reste peu de quota, on fait quand même une recherche tant qu'il y en a.
  return Math.min(config.rechercheMaxParScan, reste, Math.max(1, parScan));
}

// Ordre : les dates idéales et le meilleur prix connu de chaque ville s'ils datent de plus de deux jours,
// puis les dates vérifiées il y a le plus longtemps. "villes" contient les prix connus de chaque ville cherchée.
const VIEUX = 36 * 3600000; // deux scans du matin à la suite n'ont pas à revérifier les mêmes dates

export function choisirPaire(toutes, villes, config, jour, now) {
  const futures = toutes.filter((p) => p.depart > jour);
  const vu = (c) => villes.map((v) => v[c]?.vu ?? '').sort()[0];
  const prioritaires = [cle(config.ideal.depart, config.ideal.retour)];
  for (const v of villes) {
    const prix = Object.entries(v).filter(([, x]) => x.prix != null).sort((a, b) => a[1].prix - b[1].prix);
    if (prix.length) prioritaires.push(prix[0][0]);
  }
  const urgente = prioritaires.find((c) => futures.some((p) => p.cle === c) && !(now - Date.parse(vu(c)) < VIEUX));
  if (urgente) return futures.find((p) => p.cle === urgente);
  const loin = (p) =>
    Math.abs(ecart(p.depart, config.ideal.depart)) + Math.abs(ecart(p.retour, config.ideal.retour));
  return futures.sort((a, b) => vu(a.cle).localeCompare(vu(b.cle)) || loin(a) - loin(b))[0];
}
