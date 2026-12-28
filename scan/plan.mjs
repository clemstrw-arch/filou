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

// Ordre : les dates idéales, le meilleur prix connu (pour confirmer qu'il tient), puis les plus anciennes.
export function choisirPaires(toutes, connues, n, config, jour, vuAujourdhui) {
  const futures = toutes.filter((p) => p.depart > jour);
  const ideale = cle(config.ideal.depart, config.ideal.retour);
  const meilleure = Object.entries(connues)
    .filter(([, v]) => v.prix != null)
    .sort((a, b) => a[1].prix - b[1].prix)[0]?.[0];
  const loin = (p) =>
    Math.abs(ecart(p.depart, config.ideal.depart)) + Math.abs(ecart(p.retour, config.ideal.retour));
  const parAnciennete = [...futures].sort(
    (a, b) => (connues[a.cle]?.vu ?? '').localeCompare(connues[b.cle]?.vu ?? '') || loin(a) - loin(b),
  );
  const prioritaires = [ideale, meilleure]
    .map((c) => futures.find((p) => p.cle === c))
    .filter((p) => p && !vuAujourdhui(connues[p.cle]?.vu));
  return [...new Set([...prioritaires, ...parAnciennete])].slice(0, Math.max(0, n));
}
