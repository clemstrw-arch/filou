// Un scan : lire le quota, chercher les prix, mettre à jour les données du site, prévenir.
import { choisirAlertes, envoyer, messageAlerte, messageResume } from './alertes.mjs';
import * as logements from './logements.mjs';
import { budget, choisirPaire, fenetresDeals, paires, surplus } from './plan.mjs';
import * as serpapi from './serpapi.mjs';
import { voyagesUtiles } from '../site/js/choix.js';
import { ajouter, cle, datesDe, enMs, JOUR, jourAParis } from '../site/js/dates.js';
import { adresseVol, codeVol, lienOffre } from '../site/js/offre.js';
import { auVraiPrix } from '../site/js/retour.js';
import { enumerer } from '../site/js/textes.js';
import { prixHabituel, verdict } from '../site/js/verdict.js';

const FRAICHEUR_AILLEURS = 5 * JOUR;
const SEMAINE = 6.5 * JOUR; // un peu moins de sept jours, pour que l'heure exacte du scan ne compte pas
const age = (quand, now) => now - Date.parse(quand); // NaN si on ne sait pas

// L'adresse du site GitHub Pages, déduite du nom du dépôt.
function adresseSite({ GITHUB_REPOSITORY: depot }) {
  const [qui, nom] = (depot ?? '').split('/');
  return nom ? `https://${qui.toLowerCase()}.github.io/${nom}/` : null;
}

// Compte les recherches. Une panne est notée sans arrêter le scan, sauf si la clé est refusée ou le quota vide.
function compteur(reste) {
  return {
    reste,
    faites: 0,
    reussies: 0,
    erreurs: [],
    async essayer(nom, recherche) {
      this.reste--;
      this.faites++;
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

// Les comptes SerpApi à utiliser. Une ville avec sa propre "cle" (le nom d'un secret) a son propre quota,
// et n'est suivie que si ce secret existe. "max" limite ses recherches de vols. "enPlus" : ce qui reste sert aux
// vols retour et aux logements de toutes les villes.
function listerComptes(config, env) {
  const autres = config.destinations.filter((v) => v.cle && env[v.cle]);
  return [
    { cle: env.SERPAPI_KEY, tour: config.tour, max: config.rechercheMaxParScan, principal: true },
    ...autres.map((v) => ({
      cle: env[v.cle],
      tour: [[v.id]],
      max: v.rechercheMaxParScan ?? config.rechercheMaxParScan,
      enPlus: v.cle === config.cleEnPlus,
    })),
  ];
}

// Une ville suivie, avec toutes ses dates possibles et ses prix déjà connus.
function suivre(ville, config, donnees) {
  const connue = donnees?.destinations?.[ville.id];
  const nuits = ville.nuits ?? config.nuits;
  const toutes = paires({ fenetre: config.fenetre, nuits });
  // Si la durée change dans les réglages, les prix qui n'en font plus partie ne seraient plus jamais vérifiés.
  const prix = {};
  for (const { cle } of toutes) if (connue?.paires?.[cle]) prix[cle] = connue.paires[cle];
  return {
    ...ville,
    nuits,
    ideal: ville.ideal ?? config.ideal,
    toutes,
    paires: prix,
    historique: connue?.historique ?? [],
    suivi: connue?.suivi ?? null,
    quartiers: (ville.quartiers ?? []).map((q) => ({ ...connue?.quartiers?.find(({ id }) => id === q.id), ...q })),
  };
}

// Le prix à payer pour des dates : celui du retour le moins cher s'il est connu, sinon celui annoncé par Google.
const vraiPrix = ({ prix, options }) => auVraiPrix(options)[0]?.prix ?? prix;

// Les dates à venir les moins chères d'une ville, ou undefined si aucun prix n'est connu.
const meilleurePaire = ({ toutes, paires }, jour) =>
  toutes
    .filter((p) => p.depart > jour && paires[p.cle]?.prix != null)
    .sort((a, b) => vraiPrix(paires[a.cle]) - vraiPrix(paires[b.cle]))[0];

export async function scanner({
  config,
  donnees,
  etat,
  env,
  now = new Date(),
  api = { ...serpapi, ...logements },
  envoi = envoyer,
  log = console.log,
}) {
  const jour = jourAParis(now);
  const vu = now.toISOString();
  if (!paires(config).some((p) => p.depart > jour)) {
    log('La période de voyage est passée : plus rien à chercher.');
    return { donnees, etat, erreurs: [] };
  }

  const villes = config.destinations.filter((v) => !v.cle || env[v.cle]).map((v) => suivre(v, config, donnees));
  const suite = { ...etat };
  const jetons = new Map(); // pour chaque vol aller trouvé par ce scan, de quoi demander ses retours
  const erreurs = [];

  // Les recherches qui ne dépendent pas les unes des autres partent en même temps. Les retours attendent les allers
  // de toutes les villes. Les logements prennent ce qui reste, donc ils passent après.
  const passages = (await Promise.all(listerComptes(config, env).map(chercherVols))).filter(Boolean);
  for (const { compte, quota, reglages, recherches } of passages.filter((p) => p.compte.enPlus)) {
    recherches.reste = surplus(quota, reglages, jour, recherches.faites);
    await chercherRetours(compte.cle, recherches);
    await chercherLogements(compte.cle, recherches);
  }
  const ailleurs = passages.flatMap((p) => p.ailleurs);
  erreurs.push(...passages.flatMap((p) => p.recherches.erreurs));

  // Les bons plans et les vols aller d'un compte. null si le compte est en panne : les autres cherchent quand même.
  async function chercherVols(compte) {
    const groupes = compte.tour.map((ids) => ids.map((id) => villes.find((v) => v.id === id)));
    const sesVilles = [...new Set(groupes.flat())];
    const usages = [...sesVilles.map((v) => v.nom), ...(compte.enPlus ? ['les retours', 'les logements'] : [])];
    const noms = enumerer(usages);
    let quota;
    try {
      quota = await api.compte(compte.cle);
    } catch (e) {
      erreurs.push(`${noms} : ${e.message}`);
      return null;
    }
    const reglages = { ...config, rechercheMaxParScan: compte.max };
    const recherches = compteur(budget(quota, reglages, jour, Math.floor(Number(env.RECHERCHES)) || 0));
    log(
      `${noms} : il reste ${quota.total_searches_left} recherches, renouvelées le ${quota.plan_renewal_date ?? '?'}. ` +
        `Déjà utilisées ce mois-ci : ${quota.this_month_usage ?? '?'}. Pour ce scan : ${recherches.reste}.`,
    );
    const [ailleurs] = await Promise.all([
      compte.principal ? chercherAilleurs(compte.cle, recherches) : [],
      chercherSuivies(compte, groupes, sesVilles, recherches),
    ]);
    return { compte, usages, quota, reglages, recherches, ailleurs };
  }

  // Une fois par jour, les bons plans vers toutes les destinations.
  async function chercherAilleurs(apiKey, recherches) {
    const fenetres = fenetresDeals(config, jour);
    if (recherches.reste <= 1 || !fenetres.length || etat.dernierDeals === jour) return [];
    const i = (etat.tourDeals ?? 0) % fenetres.length;
    const f = fenetres[i];
    const deals = await recherches.essayer(`Deals du ${f.debut} au ${f.fin}`, () =>
      api.chercherDeals(config, f, apiKey),
    );
    if (!deals) return [];
    suite.dernierDeals = jour;
    suite.tourDeals = i + 1;
    const suivis = villes.flatMap((v) => v.arrivees); // ces villes ont leur propre recherche, plus précise
    const { debut, fin } = config.fenetre;
    return deals
      .filter((d) => !suivis.includes(d.vers) && d.depart >= debut && d.retour <= fin)
      .map((d) => ({ ...d, vu }));
  }

  // Les vols que le site montre en premier pour une ville. "option" est le vol à compléter dans les données.
  function volsDeLaReglette({ paires, ideal }) {
    const vols = Object.entries(paires)
      .filter(([dates]) => datesDe(dates)[0] > jour)
      .flatMap(([dates, { options = [] }]) => options.map((option) => ({ ...option, cle: dates, option })));
    return voyagesUtiles(vols, cle(ideal.depart, ideal.retour));
  }

  // Leurs dates, quand il manque le vol retour.
  function sansRetour(ville) {
    if (!env[config.cleEnPlus]) return [];
    return volsDeLaReglette(ville).flatMap(({ option, cle: dates }) => (option.retours ? [] : [dates]));
  }

  // Le vol retour de chaque vol de la réglette. Google ne le donne qu'à partir d'un aller trouvé à l'instant :
  // on s'occupe donc seulement des vols trouvés par ce scan. Il est redemandé si le prix change, ou après deux semaines.
  // Un retour très long peut faire sortir un vol de la réglette et en faire entrer un autre : on recommence après chacun.
  async function chercherRetours(apiKey, recherches) {
    const aChercher = ({ option: { prix, retours }, option }) =>
      jetons.has(option) && !(retours?.prix === prix && age(retours.vu, now) < 2 * SEMAINE);
    let enPanne = false; // inutile d'insister pendant ce scan
    const completer = async (ville) => {
      let vol;
      while (!enPanne && recherches.reste > 0 && (vol = volsDeLaReglette(ville).find(aChercher))) {
        const { option, cle: dates } = vol;
        const [depart, retour] = datesDe(dates);
        const nom = `Retour de ${ville.nom}, ${option.compagnie}, ${depart} → ${retour}`;
        const choix = await recherches.essayer(nom, () =>
          api.chercherRetours(config, ville, { depart, retour }, jetons.get(option), apiKey),
        );
        if (choix) {
          option.retours = { prix: option.prix, vu, choix };
          log(`${nom} : ${choix.map((v) => `${v.prix} € en ${Math.round(v.duree / 60)} h`).join(', ') || 'aucun'}`);
        } else enPanne = true;
      }
    };
    await Promise.all(villes.map(completer));
  }

  // Une fois par semaine, le prix d'une nuit dans chaque quartier, à l'hôtel et en Airbnb, aux dates idéales.
  async function chercherLogements(apiKey, recherches) {
    if (!config.logement) return;
    const { personnes } = config.logement;
    const quartiers = villes
      .filter((v) => v.ideal.depart > jour)
      .flatMap((ville) => ville.quartiers.map((quartier) => ({ ville, quartier })));
    const chercherType = async (type, chercher) => {
      for (const { ville, quartier } of quartiers) {
        if (age(quartier[type]?.vu, now) < SEMAINE) continue;
        if (recherches.reste <= 0) return;
        const nom = `${type}, ${quartier.nom}`;
        const voyage = { quartier, ville, sejour: ville.ideal, personnes };
        const trouve = await recherches.essayer(nom, () => chercher(voyage, apiKey));
        if (!trouve) return; // en panne : inutile d'insister pendant ce scan
        quartier[type] = { ...trouve, vu };
        log(`${nom} : ${trouve.nuit ?? '?'} € par personne et par nuit, sur ${trouve.nombre} logements`);
      }
    };
    await Promise.all([chercherType('hotel', api.chercherHotels), chercherType('airbnb', api.chercherAirbnb)]);
  }

  // Une fois par semaine, chaque ville est cherchée seule à ses meilleures dates : c'est la seule façon
  // d'avoir son prix habituel et son historique. Le reste du temps, les groupes passent à tour de rôle.
  async function chercherSuivies(compte, groupes, sesVilles, recherches) {
    let tour = compte.principal ? (etat.tour ?? 0) : 0;
    const aSuivre = sesVilles.filter((v) => !(age(v.suivi?.vu, now) < SEMAINE) && meilleurePaire(v, jour));
    while (recherches.reste > 0) {
      const seule = aSuivre.shift();
      const groupe = seule ? [seule] : groupes[tour++ % groupes.length];
      const paire = seule
        ? meilleurePaire(seule, jour)
        : choisirPaire(
            groupe[0].toutes,
            groupe.map((v) => v.paires),
            groupe[0],
            jour,
            now.getTime(),
            groupe.flatMap(sansRetour),
          );
      // Plus aucun départ possible, ou tout a déjà été vérifié par ce scan.
      if (!paire || groupe.every((v) => v.paires[paire.cle]?.vu === vu)) {
        recherches.reste--;
        continue;
      }
      const noms = enumerer(groupe.map((v) => v.nom));
      const trouves = await recherches.essayer(`${noms} ${paire.cle}`, () =>
        api.chercherVilles(config, groupe, paire, compte.cle),
      );
      if (!trouves) continue;
      for (const ville of groupe) noter(ville, paire, trouves[ville.id], groupe.length === 1, Boolean(seule));
    }
    if (compte.principal) suite.tour = tour % groupes.length;
  }

  function noter(ville, paire, { historique, ...vol }, cherchee, aSuivre) {
    const avant = ville.paires[paire.cle];
    vol.options = vol.options?.map(({ jeton, ...option }) => {
      const connu = avant?.options?.find((o) => codeVol(o.vols) === codeVol(option.vols));
      if (connu?.retours) option.retours = connu.retours;
      if (jeton) jetons.set(option, jeton);
      return option;
    });
    const etaitA = avant?.prix ? ` (avant : ${avant.prix} €)` : '';
    log(`${ville.nom}, ${paire.depart} → ${paire.retour} : ${vol.prix ? `${vol.prix} €` : 'aucun vol'}${etaitA}`);
    if (vol.prix == null) {
      ville.paires[paire.cle] = { prix: null, vu };
    } else {
      // Cherchée avec d'autres, une ville n'a pas de prix habituel : on garde le dernier connu.
      ville.paires[paire.cle] = { ...vol, habituel: vol.habituel ?? avant?.habituel ?? null, vu };
    }
    const meilleure = cherchee && meilleurePaire(ville, jour)?.cle === paire.cle;
    if (aSuivre || meilleure) ville.suivi = { cle: paire.cle, vu, prix: historique ?? [] };
  }

  if (!passages.some((p) => p.recherches.reussies)) return { donnees, etat: suite, erreurs };

  const { fenetre, ideal, remiseMin, logement } = config;
  const quotas = passages.map(({ usages, quota, recherches }) => ({
    villes: usages,
    reste: quota.total_searches_left - recherches.faites,
    renouvellement: quota.plan_renewal_date ?? null,
  }));
  const nouvelles = {
    maj: vu,
    reglages: { fenetre, ideal, remiseMin, parLogement: logement?.personnes },
    quotas,
    destinations: Object.fromEntries(villes.map((v) => [v.id, resumer(v, jour)])),
    ailleurs: fusionner(donnees?.ailleurs ?? [], ailleurs, jour, now),
  };

  // Les prix trouvés par ce scan. On les lit seulement maintenant, car les retours ont pu les changer.
  const suivies = villes.flatMap((ville) =>
    ville.toutes
      .filter((p) => ville.paires[p.cle]?.vu === vu && ville.paires[p.cle].prix != null)
      .map((paire) => pourDiscord(ville, paire, config, env)),
  );
  suite.alertes = { ...etat.alertes };
  const discord = { config, now, envoi, webhook: env.DISCORD_WEBHOOK };
  try {
    log(await prevenir({ suivies, ailleurs }, suite.alertes, discord));
    const dimanche = dernierDimanche(now);
    if (etat.dernierResume !== dimanche && (await envoyerResume(villes, nouvelles, jour, env, discord))) {
      suite.dernierResume = dimanche;
      log('Point de la semaine envoyé sur Discord.');
    }
  } catch (e) {
    erreurs.push(e.message);
  }
  return { donnees: nouvelles, etat: suite, erreurs };
}

// Le vol le moins cher pour des dates, à son vrai prix, avec ses liens vers l'offre et vers Filou.
function pourDiscord(ville, paire, config, env) {
  const vol = ville.paires[paire.cle];
  const options = auVraiPrix(vol.options);
  const vols = options[0]?.vols;
  const voyage = { depart: paire.depart, retour: paire.retour };
  const aeroports = { departs: config.departs, arrivees: ville.arrivees };
  const site = adresseSite(env);
  return {
    ...vol,
    ...options[0],
    ...voyage,
    options,
    direct: options.find((o) => o.escales === 0) ?? vol.direct,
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
  if (!(await envoi(messageAlerte(choix), webhook))) return 'Bon prix trouvé, mais DISCORD_WEBHOOK manque.';
  for (const { id, prix } of alertes) deja[id] = { prix, quand: now.toISOString() };
  return `Bons prix envoyés sur Discord : ${alertes.length}.`;
}

// Le point de la semaine part le dimanche après-midi, ou au scan suivant si celui-là a manqué.
function dernierDimanche(now) {
  const jour = jourAParis(now - JOUR / 2); // avant midi, on est encore "la veille"
  return ajouter(jour, -new Date(enMs(jour)).getUTCDay());
}

function envoyerResume(villes, { ailleurs, quotas }, jour, env, { config, envoi, webhook }) {
  const avecPrix = villes.filter((v) => meilleurePaire(v, jour));
  if (!avecPrix.length) return false;
  const lignes = avecPrix.map((ville) => {
    const paire = meilleurePaire(ville, jour);
    const vol = pourDiscord(ville, paire, config, env);
    const semaineDerniere = ajouter(jour, -7);
    const memesDates = ville.suivi?.cle === paire.cle ? ville.suivi.prix : [];
    const avant = memesDates.findLast((p) => p.jour <= semaineDerniere)?.prix;
    return {
      ...vol,
      // L'ancien prix est celui annoncé par Google : on lui ajoute l'écart d'aujourd'hui avec le vrai prix.
      avant: avant && avant + vol.prix - ville.paires[paire.cle].prix,
      avis: verdict({
        prix: vol.prix,
        depart: paire.depart,
        seuil: ville.seuil,
        habituel: prixHabituel(ville.paires, paire.cle),
        valise: vol.options[0]?.valise,
        jour,
      }),
    };
  });
  return envoi(messageResume({ villes: lignes, ailleurs, quotas }), webhook);
}

// Ce que le site affiche pour une ville : les départs à venir et le meilleur prix de chaque jour.
function resumer(ville, jour) {
  const futures = Object.fromEntries(Object.entries(ville.paires).filter(([cle]) => datesDe(cle)[0] > jour));
  const prix = Object.values(futures)
    .map((x) => x.prix)
    .filter((x) => x != null);
  const historique = ville.historique.filter((h) => h.jour !== jour);
  if (prix.length) historique.push({ jour, prix: Math.min(...prix) });
  const { nom, seuil, nuits, ideal, suivi } = ville;
  const quartiers = ville.quartiers.map(({ centre, rayon, ...q }) => q);
  return { nom, seuil, nuits, ideal, paires: futures, historique, suivi, quartiers };
}

// Les bons plans du jour remplacent les anciens pour les mêmes dates. Les trop vieux disparaissent.
function fusionner(anciens, nouveaux, jour, now) {
  const voyage = (d) => `${d.vers}_${cle(d.depart, d.retour)}`;
  const remplaces = new Set(nouveaux.map(voyage));
  return [...anciens.filter((d) => !remplaces.has(voyage(d))), ...nouveaux]
    .filter((d) => now - Date.parse(d.vu) < FRAICHEUR_AILLEURS && d.depart > jour)
    .sort((a, b) => (b.remise ?? 0) - (a.remise ?? 0) || a.prix - b.prix);
}
