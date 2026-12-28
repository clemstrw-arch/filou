// Un scan : lire le quota, chercher, mettre à jour les données du site, prévenir.
import { readFile, writeFile } from 'node:fs/promises';
import { aujourdhui } from './dates.mjs';
import { budget, choisirPaires, cle, fenetresDeals, paires } from './plan.mjs';
import * as serpapi from './serpapi.mjs';
import { choisirAlertes, envoyer } from './alertes.mjs';

const FRAICHEUR_AILLEURS = 5; // jours

export async function scanner({ config, donnees, etat, env, now = new Date(), api = serpapi, envoi = envoyer, log = console.log }) {
  const jour = aujourdhui(now);
  const erreurs = [];
  const toutes = paires(config);
  if (!toutes.some((p) => p.depart > jour)) {
    log('La période de voyage est passée : plus rien à chercher.');
    return { donnees, etat, erreurs };
  }

  // Les prix d'exemple ne doivent jamais se mélanger aux vrais.
  const base = donnees && !donnees.exemple ? donnees : { miami: { paires: {}, historique: [] }, ailleurs: [] };
  const connues = { ...base.miami.paires };
  let ailleurs = [...base.ailleurs];
  const memeJour = (iso) => Boolean(iso) && aujourdhui(new Date(iso)) === jour;

  const compte = await api.compte(env.SERPAPI_KEY);
  let n = budget(compte, config, jour);
  log(`Quota restant : ${compte.total_searches_left}. Recherches pour ce scan : ${n}.`);
  const vu = now.toISOString();
  const vusMiami = [];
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
        if (config.arrivees.includes(d.vers)) continue; // Miami a sa propre recherche, plus précise
        if (d.depart < config.fenetre.debut || d.retour > config.fenetre.fin) continue;
        vusAilleurs.push({ ...d, vu });
      }
      const memes = new Set(vusAilleurs.map((d) => `${d.vers}_${d.depart}_${d.retour}`));
      ailleurs = ailleurs.filter((d) => !memes.has(`${d.vers}_${d.depart}_${d.retour}`)).concat(vusAilleurs);
    }
  }

  for (const p of choisirPaires(toutes, connues, n, config, jour, memeJour)) {
    if (arret) break;
    const r = await essayer(`Miami ${p.cle}`, () => api.chercherMiami(config, p, env.SERPAPI_KEY));
    if (!r) continue;
    connues[p.cle] = { ...r, vu };
    if (r.prix != null) vusMiami.push({ ...r, ...p, vu });
    log(`${p.depart} → ${p.retour} : ${r.prix == null ? 'aucun vol' : r.prix + ' €'}`);
  }

  if (!reussies) return { donnees, etat, erreurs };

  ailleurs = ailleurs
    .filter((d) => now - Date.parse(d.vu) < FRAICHEUR_AILLEURS * 86400000 && d.depart > jour)
    .sort((a, b) => (b.remise ?? 0) - (a.remise ?? 0) || a.prix - b.prix);
  for (const k of Object.keys(connues)) if (k.slice(0, 10) <= jour) delete connues[k];

  const prix = Object.values(connues).map((v) => v.prix).filter((x) => x != null);
  const historique = base.miami.historique.filter((h) => h.jour !== jour);
  if (prix.length) historique.push({ jour, prix: Math.min(...prix) });

  const suite = {
    exemple: false,
    maj: vu,
    reglages: {
      fenetre: config.fenetre, nuits: config.nuits, ideal: config.ideal,
      seuilMiami: config.seuilMiami, remiseMin: config.remiseMin, adultes: config.adultes,
    },
    miami: { paires: connues, historique },
    ailleurs,
  };

  const alertes = { ...(etat.alertes ?? {}) };
  const choix = choisirAlertes({ miami: vusMiami, ailleurs: vusAilleurs }, alertes, config, now.getTime());
  const tout = [...choix.miami, ...choix.ailleurs];
  if (tout.length) {
    const r = await envoi(choix, env);
    erreurs.push(...r.rates);
    if (r.aucun) log('Bon prix trouvé, mais ni Discord ni e-mail ne sont configurés.');
    // Si rien n'est parti, on ne note pas l'alerte : elle sera retentée.
    if (r.ok.length) for (const v of tout) alertes[v.id] = { prix: v.prix, quand: vu };
    log(`Alertes : ${tout.length}, envoyées par ${r.ok.join(' et ') || 'aucun canal'}.`);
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
    console.log('::warning::SERPAPI_KEY manque : aucun prix cherché. Voir le README, étape 1.');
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
