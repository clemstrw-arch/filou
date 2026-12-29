// Décide quoi chercher : le quota gratuit ne permet pas de tout vérifier chaque jour.
import { ajouter, cle, ecart, JOUR } from '../site/js/dates.js';

// Un prix plus vieux que ça est à revérifier. Moins de deux jours, pour que l'heure exacte du scan ne compte pas.
const VIEUX = 1.5 * JOUR;

// Tous les allers-retours possibles dans la fenêtre.
export function paires({ fenetre, nuits }) {
  const liste = [];
  for (let depart = fenetre.debut; ecart(depart, fenetre.fin) >= nuits.min; depart = ajouter(depart, 1)) {
    for (let n = nuits.min; n <= nuits.max; n++) {
      const retour = ajouter(depart, n);
      if (retour > fenetre.fin) break;
      liste.push({ cle: cle(depart, retour), depart, retour, nuits: n });
    }
  }
  return liste;
}

// Découpe les départs en petites fenêtres dont tous les séjours tiennent avant la date de fin.
export function fenetresDeals({ fenetre, nuits }, jour) {
  const fenetres = [];
  const dernier = ajouter(fenetre.fin, -nuits.min);
  for (let debut = fenetre.debut; debut <= dernier; debut = ajouter(debut, 3)) {
    const fin = [ajouter(debut, 2), dernier].sort()[0];
    if (fin <= jour) continue;
    fenetres.push({
      debut: debut > jour ? debut : ajouter(jour, 1),
      fin,
      min: nuits.min,
      max: Math.min(nuits.max, ecart(fin, fenetre.fin)),
    });
  }
  return fenetres;
}

const premierDuMoisSuivant = (jour) => `${ajouter(`${jour.slice(0, 8)}01`, 32).slice(0, 8)}01`;

// Combien de recherches ce scan peut dépenser sans vider le quota avant son renouvellement.
// "demande" permet de lancer à la main un scan plus gros, par exemple pour remplir le calendrier.
export function budget(compte, config, jour, demande = 0) {
  const { quota, cetteHeure, scans } = etatDuCompte(compte, config, jour);
  const possible = Math.max(0, Math.min(quota, cetteHeure));
  if (demande > 0) return Math.min(demande, possible);
  // S'il reste peu de quota, on fait quand même une recherche tant qu'il y en a.
  return Math.min(config.rechercheMaxParScan, possible, Math.max(1, Math.floor(quota / scans)));
}

// Ce qu'on peut dépenser pour les logements : le quota, moins les vols à chercher d'ici son renouvellement.
// "faites" : les recherches déjà faites par ce scan.
export function surplus(compte, config, jour, faites) {
  const { quota, cetteHeure, scans } = etatDuCompte(compte, config, jour);
  const libre = quota - scans * config.rechercheMaxParScan;
  return Math.max(0, Math.min(libre, cetteHeure) - faites);
}

function etatDuCompte(compte, config, jour) {
  const jours = Math.max(1, ecart(jour, compte.plan_renewal_date || premierDuMoisSuivant(jour)));
  return {
    quota: compte.total_searches_left ?? compte.plan_searches_left ?? 0,
    cetteHeure: (compte.account_rate_limit_per_hour ?? Infinity) - (compte.this_hour_searches ?? 0),
    scans: jours * config.scansParJour, // d'ici le renouvellement
  };
}

// Choisit les prochaines dates à vérifier : les dates idéales et le meilleur prix connu de chaque ville
// s'ils sont vieux, puis les dates "attendues", sinon les dates vérifiées il y a le plus longtemps.
// "villes" contient les prix connus de chaque ville cherchée.
export function choisirPaire(toutes, villes, { ideal }, jour, maintenant, attendues = []) {
  const futures = toutes.filter((p) => p.depart > jour);
  const vu = (cle) => villes.map((prix) => prix[cle]?.vu ?? '').sort()[0];
  const vieux = (cle) => !(maintenant - Date.parse(vu(cle)) < VIEUX);
  const meilleur = (prix) =>
    Object.keys(prix)
      .filter((cle) => prix[cle].prix != null)
      .sort((a, b) => prix[a].prix - prix[b].prix)[0];

  for (const prioritaire of [cle(ideal.depart, ideal.retour), ...villes.map(meilleur), ...attendues]) {
    const paire = futures.find((p) => p.cle === prioritaire);
    if (paire && vieux(paire.cle)) return paire;
  }
  const loin = (p) => Math.abs(ecart(p.depart, ideal.depart)) + Math.abs(ecart(p.retour, ideal.retour));
  return futures.sort((a, b) => vu(a.cle).localeCompare(vu(b.cle)) || loin(a) - loin(b))[0];
}
