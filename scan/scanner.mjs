// Un scan : lire le quota, chercher les prix, mettre à jour les données du site, prévenir.
import { choisirAlertes, envoyer } from './alertes.mjs';
import { budget, choisirPaire, fenetresDeals, paires } from './plan.mjs';
import * as serpapi from './serpapi.mjs';
import { cle, datesDe, JOUR } from '../site/js/dates.js';
import { adresseVol, lienOffre } from '../site/js/offre.js';

const FRAICHEUR_AILLEURS = 5 * JOUR;

const jourAParis = (now) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(now);

// L'adresse du site GitHub Pages, déduite du nom du dépôt.
function adresseSite({ GITHUB_REPOSITORY: depot }) {
  const [qui, nom] = (depot ?? '').split('/');
  return nom ? `https://${qui.toLowerCase()}.github.io/${nom}/` : null;
}

// Compte les recherches. Une panne est notée sans arrêter le scan, sauf si la clé est refusée ou le quota vide.
function compteur(reste) {
  return {
    reste,
    reussies: 0,
    erreurs: [],
    async essayer(nom, recherche) {
      this.reste--;
      try {
        const resultat = await recherche();
        this.reussies++;
        return resultat;
      } catch (e) {
        this.erreurs.push(`${nom} : ${e.message}`);
        if (e instanceof serpapi.ErreurBloquante) this.reste = 0;
        return null;
      }
    },
  };
}

// Une ville suivie, avec toutes ses dates possibles et ses prix déjà connus.
function suivre(ville, config, donnees) {
  const connue = donnees?.destinations?.[ville.id];
  const nuits = ville.nuits ?? config.nuits;
  const toutes = paires({ fenetre: config.fenetre, nuits });
  // Si la durée change dans les réglages, les prix qui n'en font plus partie ne seraient plus jamais vérifiés.
  const prix = {};
  for (const { cle } of toutes) if (connue?.paires?.[cle]) prix[cle] = connue.paires[cle];
  return { ...ville, nuits, toutes, paires: prix, historique: connue?.historique ?? [] };
}

export async function scanner({
  config,
  donnees,
  etat,
  env,
  now = new Date(),
  api = serpapi,
  envoi = envoyer,
  log = console.log,
}) {
  const jour = jourAParis(now);
  const vu = now.toISOString();
  if (!paires(config).some((p) => p.depart > jour)) {
    log('La période de voyage est passée : plus rien à chercher.');
    return { donnees, etat, erreurs: [] };
  }

  const compte = await api.compte(env.SERPAPI_KEY);
  const recherches = compteur(budget(compte, config, jour, Math.floor(Number(env.RECHERCHES)) || 0));
  log(
    `Quota restant : ${compte.total_searches_left}, renouvelé le ${compte.plan_renewal_date ?? '?'}. ` +
      `Déjà utilisées ce mois-ci : ${compte.this_month_usage ?? '?'}. Recherches pour ce scan : ${recherches.reste}.`,
  );

  const villes = config.destinations.map((v) => suivre(v, config, donnees));
  const aujourdhui = { ailleurs: [], suivies: [] }; // les prix trouvés par ce scan
  let { tour = 0, tourDeals = 0, dernierDeals } = etat;

  // Une fois par jour, les bons plans vers toutes les destinations.
  const fenetres = fenetresDeals(config, jour);
  if (recherches.reste > 1 && fenetres.length && dernierDeals !== jour) {
    const i = tourDeals % fenetres.length;
    const f = fenetres[i];
    const deals = await recherches.essayer(`Deals du ${f.debut} au ${f.fin}`, () =>
      api.chercherDeals(config, f, env.SERPAPI_KEY),
    );
    if (deals) {
      dernierDeals = jour;
      tourDeals = i + 1;
      const suivis = villes.flatMap((v) => v.arrivees); // ces villes ont leur propre recherche, plus précise
      const { debut, fin } = config.fenetre;
      aujourdhui.ailleurs = deals
        .filter((d) => !suivis.includes(d.vers) && d.depart >= debut && d.retour <= fin)
        .map((d) => ({ ...d, vu }));
    }
  }

  // Le reste va aux villes suivies, à tour de rôle.
  for (; recherches.reste > 0; tour++) {
    const groupe = config.tour[tour % config.tour.length].map((id) => villes.find((v) => v.id === id));
    const prixConnus = groupe.map((v) => v.paires);
    const paire = choisirPaire(groupe[0].toutes, prixConnus, config, jour, now.getTime());
    if (!paire) {
      recherches.reste--; // plus aucun départ possible pour ces villes
      continue;
    }
    const noms = groupe.map((v) => v.nom).join(' et ');
    const trouves = await recherches.essayer(`${noms} ${paire.cle}`, () =>
      api.chercherVilles(config, groupe, paire, env.SERPAPI_KEY),
    );
    if (!trouves) continue;
    for (const ville of groupe) {
      const avant = ville.paires[paire.cle];
      const vol = trouves[ville.id];
      const etaitA = avant?.prix ? ` (avant : ${avant.prix} €)` : '';
      log(`${ville.nom}, ${paire.depart} → ${paire.retour} : ${vol.prix ? `${vol.prix} €` : 'aucun vol'}${etaitA}`);
      if (vol.prix == null) {
        ville.paires[paire.cle] = { prix: null, vu };
        continue;
      }
      // Google ne donne le prix habituel que pour une ville seule : on garde le dernier connu.
      ville.paires[paire.cle] = { ...vol, habituel: vol.habituel ?? avant?.habituel ?? null, vu };
      aujourdhui.suivies.push(pourAlerte(ville, paire, vol, config, env));
    }
  }

  const { erreurs } = recherches;
  const suite = { ...etat, dernierDeals, tourDeals, tour: tour % config.tour.length };
  if (!recherches.reussies) return { donnees, etat: suite, erreurs };

  suite.alertes = { ...etat.alertes };
  try {
    log(await prevenir(aujourdhui, suite.alertes, { config, now, envoi, webhook: env.DISCORD_WEBHOOK }));
  } catch (e) {
    erreurs.push(e.message);
  }

  const { fenetre, nuits, ideal, remiseMin } = config;
  return {
    donnees: {
      maj: vu,
      reglages: { fenetre, nuits, ideal, remiseMin },
      destinations: Object.fromEntries(villes.map((v) => [v.id, resumer(v, jour)])),
      ailleurs: fusionner(donnees?.ailleurs ?? [], aujourdhui.ailleurs, jour, now),
    },
    etat: suite,
    erreurs,
  };
}

// Ce qu'il faut savoir d'un vol pour écrire une alerte, avec ses liens vers l'offre et vers Filou.
function pourAlerte(ville, paire, vol, config, env) {
  const vols = vol.options[0]?.vols;
  const voyage = { depart: paire.depart, retour: paire.retour };
  const aeroports = { departs: config.departs, arrivees: ville.arrivees };
  const site = adresseSite(env);
  return {
    ...vol,
    ...voyage,
    id: `${ville.id}_${paire.cle}`,
    ville: ville.nom,
    seuil: ville.seuil,
    lien: lienOffre({ vols, ...voyage, ...aeroports, voyageurs: config.adultes }, vol.lien),
    page: site && site + adresseVol(ville.id, paire.cle, vols),
  };
}

// Envoie les alertes et les note dans "deja". Si l'envoi échoue, rien n'est noté : il sera retenté.
async function prevenir(trouves, deja, { config, now, envoi, webhook }) {
  const choix = choisirAlertes(trouves, deja, config, now.getTime());
  const alertes = [...choix.suivies, ...choix.ailleurs];
  if (!alertes.length) return 'Aucun prix sous tes seuils.';
  if (!(await envoi(choix, webhook))) return 'Bon prix trouvé, mais DISCORD_WEBHOOK manque.';
  for (const { id, prix } of alertes) deja[id] = { prix, quand: now.toISOString() };
  return `${alertes.length} bons prix envoyés sur Discord.`;
}

// Ce que le site affiche pour une ville : les départs à venir et le meilleur prix de chaque jour.
function resumer(ville, jour) {
  const futures = Object.fromEntries(Object.entries(ville.paires).filter(([cle]) => datesDe(cle)[0] > jour));
  const prix = Object.values(futures)
    .map((x) => x.prix)
    .filter((x) => x != null);
  const historique = ville.historique.filter((h) => h.jour !== jour);
  if (prix.length) historique.push({ jour, prix: Math.min(...prix) });
  return { nom: ville.nom, seuil: ville.seuil, nuits: ville.nuits, paires: futures, historique };
}

// Les bons plans du jour remplacent les anciens pour les mêmes dates. Les trop vieux disparaissent.
function fusionner(anciens, nouveaux, jour, now) {
  const voyage = (d) => `${d.vers}_${cle(d.depart, d.retour)}`;
  const remplaces = new Set(nouveaux.map(voyage));
  return [...anciens.filter((d) => !remplaces.has(voyage(d))), ...nouveaux]
    .filter((d) => now - Date.parse(d.vu) < FRAICHEUR_AILLEURS && d.depart > jour)
    .sort((a, b) => (b.remise ?? 0) - (a.remise ?? 0) || a.prix - b.prix);
}
