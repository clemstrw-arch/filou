// Un scan : lire le quota, chercher, mettre à jour les données du site, prévenir.
import { readFile, writeFile } from 'node:fs/promises';
import { aujourdhui } from './dates.mjs';
import { budget, choisirPaire, fenetresDeals, paires } from './plan.mjs';
import * as serpapi from './serpapi.mjs';
import { choisirAlertes, envoyer } from './alertes.mjs';
import { adresseVol, lienOffre } from '../site/js/offre.js';

const FRAICHEUR_AILLEURS = 5; // jours

// Les prix relevés avant l'ajout des détails de vol (escale, avion...) repassent en premier.
const aRevoir = (l, vu) => Object.fromEntries(Object.entries(l).map(([k, x]) => [k, x.prix != null && !x.options && x.vu !== vu ? { ...x, vu: undefined } : x]));

// L'adresse du site GitHub Pages, déduite du nom du dépôt.
const page = ({ GITHUB_REPOSITORY: r }) => { const [qui, nom] = (r ?? '').split('/'); return nom ? `https://${qui.toLowerCase()}.github.io/${nom}/` : null; };

export async function scanner({ config, donnees, etat, env, now = new Date(), api = serpapi, envoi = envoyer, log = console.log }) {
  const jour = aujourdhui(now);
  const erreurs = [];
  if (!paires(config).some((p) => p.depart > jour)) {
    log('La période de voyage est passée : plus rien à chercher.');
    return { donnees, etat, erreurs };
  }

  const villes = config.destinations.map((v) => {
    const nuits = v.nuits ?? config.nuits;
    const toutes = paires({ fenetre: config.fenetre, nuits });
    // Si la durée change dans les réglages, les prix qui n'en font plus partie ne seraient plus jamais vérifiés.
    const connues = donnees?.destinations?.[v.id]?.paires ?? {};
    const gardees = Object.fromEntries(toutes.filter((p) => connues[p.cle]).map((p) => [p.cle, connues[p.cle]]));
    return { ...v, nuits, toutes, paires: gardees, historique: donnees?.destinations?.[v.id]?.historique ?? [] };
  });
  const arrivees = villes.flatMap((v) => v.arrivees);
  let ailleurs = [...(donnees?.ailleurs ?? [])];

  const compte = await api.compte(env.SERPAPI_KEY);
  let n = budget(compte, config, jour, Math.floor(Number(env.RECHERCHES)) || 0);
  log(`Quota restant : ${compte.total_searches_left}, renouvelé le ${compte.plan_renewal_date ?? '?'}. Déjà utilisées ce mois-ci : ${compte.this_month_usage ?? '?'}. Recherches pour ce scan : ${n}.`);
  const vu = now.toISOString();
  const vusSuivies = [];
  const vusAilleurs = [];
  let reussies = 0;
  let arret = false;

  const essayer = async (nom, action) => {
    try { const r = await action(); reussies++; return r; } catch (e) {
      erreurs.push(`${nom} : ${e.message}`);
      if (e instanceof serpapi.ErreurBloquante) arret = true;
      return null;
    }
  };

  // Une fois par jour, les bons plans vers toutes les destinations.
  const fenetres = fenetresDeals(config, jour);
  if (n > 1 && fenetres.length && etat.dernierDeals !== jour) {
    const i = (etat.tourDeals ?? 0) % fenetres.length;
    const f = fenetres[i];
    n--;
    const deals = await essayer(`Deals du ${f.debut} au ${f.fin}`, () => api.chercherDeals(config, f, env.SERPAPI_KEY));
    if (deals) {
      etat = { ...etat, dernierDeals: jour, tourDeals: i + 1 };
      for (const d of deals) {
        if (arrivees.includes(d.vers)) continue; // les villes suivies ont leur propre recherche, plus précise
        if (d.depart < config.fenetre.debut || d.retour > config.fenetre.fin) continue;
        vusAilleurs.push({ ...d, vu });
      }
      const memes = new Set(vusAilleurs.map((d) => `${d.vers}_${d.depart}_${d.retour}`));
      ailleurs = ailleurs.filter((d) => !memes.has(`${d.vers}_${d.depart}_${d.retour}`)).concat(vusAilleurs);
    }
  }

  let tour = etat.tour ?? 0;
  for (; n > 0 && !arret; n--, tour++) {
    const groupe = config.tour[tour % config.tour.length].map((id) => villes.find((v) => v.id === id));
    const p = choisirPaire(groupe[0].toutes, groupe.map((v) => aRevoir(v.paires, vu)), config, jour, now.getTime());
    if (!p) continue; // plus aucun départ possible pour ces villes
    const noms = groupe.map((v) => v.nom).join(' et ');
    const r = await essayer(`${noms} ${p.cle}`, () => api.chercherVilles(config, groupe, p, env.SERPAPI_KEY));
    if (!r) continue;
    for (const v of groupe) {
      const avant = v.paires[p.cle];
      const prix = r[v.id];
      // Google ne donne le prix habituel que pour une ville seule : on garde le dernier connu.
      v.paires[p.cle] = prix.prix == null ? { prix: null, vu } : { ...prix, habituel: prix.habituel ?? avant?.habituel ?? null, vu };
      if (prix.prix != null) {
        const { vols } = prix.options?.[0] ?? {};
        const lien = lienOffre({ vols, depart: p.depart, retour: p.retour, departs: config.departs, arrivees: v.arrivees, voyageurs: config.adultes }, prix.lien);
        vusSuivies.push({ ...v.paires[p.cle], ...p, id: `${v.id}_${p.cle}`, ville: v.nom, seuil: v.seuil, lien, page: page(env) && page(env) + adresseVol(v.id, p.cle, vols) });
      }
      log(`${v.nom}, ${p.depart} → ${p.retour} : ${prix.prix == null ? 'aucun vol' : prix.prix + ' €'}${avant?.prix ? ` (avant : ${avant.prix} €)` : ''}`);
    }
  }
  etat = { ...etat, tour: tour % config.tour.length };

  if (!reussies) return { donnees, etat, erreurs };

  ailleurs = ailleurs
    .filter((d) => now - Date.parse(d.vu) < FRAICHEUR_AILLEURS * 86400000 && d.depart > jour)
    .sort((a, b) => (b.remise ?? 0) - (a.remise ?? 0) || a.prix - b.prix);
  const destinations = {};
  for (const v of villes) {
    const futures = Object.fromEntries(Object.entries(v.paires).filter(([k]) => k.slice(0, 10) > jour));
    const prix = Object.values(futures).map((x) => x.prix).filter((x) => x != null);
    const historique = v.historique.filter((h) => h.jour !== jour);
    if (prix.length) historique.push({ jour, prix: Math.min(...prix) });
    destinations[v.id] = { nom: v.nom, seuil: v.seuil, nuits: v.nuits, paires: futures, historique };
  }

  const { fenetre, nuits, ideal, remiseMin, adultes } = config;
  const suite = { maj: vu, reglages: { fenetre, nuits, ideal, remiseMin, adultes }, destinations, ailleurs };

  const alertes = { ...(etat.alertes ?? {}) };
  const choix = choisirAlertes({ suivies: vusSuivies, ailleurs: vusAilleurs }, alertes, config, now.getTime());
  const tout = [...choix.suivies, ...choix.ailleurs];
  if (tout.length) {
    // Une alerte qui n'est pas partie n'est pas notée : elle sera retentée.
    try {
      if (await envoi(choix, env.DISCORD_WEBHOOK)) {
        for (const v of tout) alertes[v.id] = { prix: v.prix, quand: vu };
        log(`${tout.length} bons prix envoyés sur Discord.`);
      } else log('Bon prix trouvé, mais DISCORD_WEBHOOK manque.');
    } catch (e) { erreurs.push(e.message); }
  } else log('Aucun prix sous tes seuils.');

  return { donnees: suite, etat: { ...etat, alertes }, erreurs };
}

const json = async (f, defaut) => {
  try { return JSON.parse(await readFile(f, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return defaut;
    throw e;
  }
};

if (import.meta.main ?? process.argv[1]?.endsWith('scan.mjs')) {
  const racine = new URL('../', import.meta.url);
  const fDonnees = new URL('site/data/deals.json', racine);
  const fEtat = new URL('donnees/etat.json', racine);
  if (!process.env.SERPAPI_KEY) {
    console.log('::warning::SERPAPI_KEY manque : aucun prix cherché. Voir le README.');
  } else {
    const r = await scanner({
      config: await json(new URL('config.json', racine)),
      donnees: await json(fDonnees, null),
      etat: await json(fEtat, {}),
      env: process.env,
    }).catch((e) => ({ erreurs: [e.message] }));
    if (r.donnees) await writeFile(fDonnees, JSON.stringify(r.donnees, null, 1) + '\n');
    if (r.etat) await writeFile(fEtat, JSON.stringify(r.etat, null, 1) + '\n');
    for (const e of r.erreurs) console.log(`::error::${e}`);
    if (r.erreurs.length) process.exitCode = 1;
  }
}
