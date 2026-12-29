import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config, deal, faux, jour, now, vol } from './fixtures/aide.mjs';
import { scanner } from '../scan/scanner.mjs';
import { ErreurBloquante } from '../scan/serpapi.mjs';
import { ecart } from '../site/js/dates.js';

test('un scan complet garde les prix connus et prévient une seule fois', async () => {
  const envois = [];
  const envoi = async (c) => {
    envois.push(c);
    return true;
  };
  const a = await scanner({
    config,
    donnees: null,
    etat: {},
    env: {},
    now,
    api: faux(500, [deal, { ...deal, vers: 'MIA' }]),
    envoi,
    log() {},
  });
  assert.equal(Object.keys(a.donnees.destinations.miami.paires).length, 3);
  assert.equal(Object.keys(a.donnees.destinations['los-angeles'].paires).length, 3);
  assert.equal(Object.keys(a.donnees.destinations.tokyo.paires).length, 1);
  assert.equal(a.donnees.ailleurs.length, 1);
  assert.deepEqual(a.donnees.destinations.tokyo.historique, [{ jour, prix: 500 }]);
  assert.equal(envois.length, 2, "l'alerte, puis le point de la semaine");
  assert.match(envois[0].content, /vérifie vite/);
  assert.equal(envois[0].embeds.filter((e) => /Lisbonne/.test(e.title)).length, 1);
  assert.match(envois[1].content, /point de la semaine/);
  assert.doesNotMatch(JSON.stringify(a), /api_key/);
  const b = await scanner({
    config,
    donnees: a.donnees,
    etat: a.etat,
    env: {},
    now: new Date('2027-01-10T17:00:00Z'),
    api: faux(500),
    envoi,
    log() {},
  });
  assert.equal(b.donnees.ailleurs.length, 1, 'les deals du matin restent');
  assert.ok(Object.keys(b.donnees.destinations.miami.paires).length > 3);
  assert.deepEqual(Object.keys(b.donnees.destinations), ['miami', 'los-angeles', 'tokyo']);
});

test('le point de la semaine part une fois par semaine, le dimanche après-midi', async () => {
  let donnees = null;
  let etat = {};
  const partis = [];
  const passer = async (quand, webhook = true) => {
    const envoi = async (message) => {
      if (webhook) partis.push([quand, message]);
      return webhook;
    };
    const r = await scanner({ config, donnees, etat, env: {}, now: new Date(quand), api: faux(2000), envoi, log() {} });
    ({ donnees, etat } = r);
    assert.deepEqual(r.erreurs, []);
  };
  await passer('2027-01-05T05:23:00Z', false); // mardi, Discord pas encore branché
  await passer('2027-01-05T16:23:00Z'); // branché : rattrapé tout de suite
  await passer('2027-01-06T05:23:00Z');
  await passer('2027-01-10T05:23:00Z'); // dimanche matin : trop tôt
  await passer('2027-01-10T16:23:00Z');
  await passer('2027-01-11T05:23:00Z');
  await passer('2027-01-19T05:23:00Z'); // le scan du dimanche 17 a manqué
  assert.deepEqual(
    partis.map(([quand]) => quand),
    ['2027-01-05T16:23:00Z', '2027-01-10T16:23:00Z', '2027-01-19T05:23:00Z'],
  );
  assert.match(partis[0][1].embeds[0].title, /à 2000 € : attends$/);
});

test('chaque ville est cherchée seule une fois par semaine, à ses meilleures dates', async () => {
  const connu = (prix) => ({ ...vol(prix), vu: '2027-01-09T05:00:00Z' });
  const paires = { '2027-07-17_2027-07-27': connu(700), '2027-07-16_2027-07-26': connu(620) };
  const ville = { paires, historique: [] };
  let donnees = { destinations: { miami: ville, 'los-angeles': ville }, ailleurs: [] };
  let etat = {};
  const seules = [];
  const api = {
    ...faux(630),
    chercherVilles: async (c, villes, { cle }) => {
      const seule = villes.length === 1 && villes[0].id !== 'tokyo';
      if (seule) seules.push(`${villes[0].id} ${cle}`);
      const plus = seule ? { habituel: [710, 870], historique: [{ jour: '2027-01-03', prix: 660 }] } : {};
      return Object.fromEntries(villes.map((v) => [v.id, vol(630, plus)]));
    },
  };
  const passer = async (quand) => {
    const envoi = async () => true;
    ({ donnees, etat } = await scanner({ config, donnees, etat, env: {}, now: new Date(quand), api, envoi, log() {} }));
  };
  await passer('2027-01-10T05:23:00Z');
  assert.deepEqual(seules, ['miami 2027-07-16_2027-07-26', 'los-angeles 2027-07-16_2027-07-26']);
  const { suivi, paires: apres } = donnees.destinations.miami;
  assert.deepEqual(suivi.prix, [{ jour: '2027-01-03', prix: 660 }]);
  assert.deepEqual(apres[suivi.cle].habituel, [710, 870]);
  assert.equal(apres[suivi.cle].historique, undefined, "l'historique n'est pas recopié à chaque date");
  await passer('2027-01-12T05:23:00Z');
  assert.equal(seules.length, 2, 'pas deux fois dans la semaine');
  await passer('2027-01-17T05:20:00Z');
  assert.equal(seules.length, 4);
});

test('le quota restant est compté après les recherches du scan', async () => {
  const [env, api, envoi] = [{ RECHERCHES: '5' }, faux(900), async () => true];
  const r = await scanner({ config, donnees: null, etat: {}, env, now, api, envoi, log() {} });
  assert.deepEqual(r.donnees.quotas, [
    { villes: ['Miami', 'Los Angeles', 'Tokyo'], reste: 245, renouvellement: '2027-02-01' },
  ]);
});

test("une alerte qui n'est pas partie sera retentée", async () => {
  const envoi = async () => {
    throw new Error('Discord a répondu 500');
  };
  const r = await scanner({ config, donnees: null, etat: {}, env: {}, now, api: faux(500), envoi, log() {} });
  assert.deepEqual(r.etat.alertes, {});
  assert.deepEqual(r.erreurs, ['Discord a répondu 500']);
  assert.ok(r.donnees, 'les prix sont gardés quand même');
});

test('le prix habituel et les prix déjà connus sont conservés', async () => {
  const donnees = {
    destinations: {
      miami: {
        paires: { '2027-07-17_2027-07-27': { ...vol(700), habituel: [710, 870], vu: '2027-01-01T05:00:00Z' } },
        historique: [{ jour: '2027-01-01', prix: 700 }],
      },
    },
    ailleurs: [],
  };
  const r = await scanner({
    config,
    donnees,
    etat: {},
    env: {},
    now,
    api: faux(690),
    envoi: async () => true,
    log() {},
  });
  assert.deepEqual(r.donnees.destinations.miami.paires['2027-07-17_2027-07-27'].habituel, [710, 870]);
  assert.equal(r.donnees.destinations.miami.historique.length, 2);
});

test('chaque ville peut avoir sa propre durée', async () => {
  const c = {
    ...config,
    destinations: config.destinations.map((v) => ({
      ...v,
      nuits: v.id === 'tokyo' ? { min: 14, max: 14 } : { min: 9, max: 12 },
    })),
  };
  const connu = (prix) => ({ ...vol(prix), vu: '2027-01-01T05:00:00Z' });
  const donnees = {
    destinations: {
      miami: { paires: { '2027-07-17_2027-07-25': connu(400), '2027-07-17_2027-07-29': connu(600) }, historique: [] },
    },
    ailleurs: [],
  };
  const r = await scanner({
    config: c,
    donnees,
    etat: {},
    env: { RECHERCHES: '30' },
    now,
    api: faux(700),
    envoi: async () => true,
    log() {},
  });
  const { miami, tokyo } = r.donnees.destinations;
  const nuits = (v) => Object.keys(v.paires).map((k) => ecart(k.slice(0, 10), k.slice(11)));
  assert.ok(!miami.paires['2027-07-17_2027-07-25'], 'un prix hors durée disparaît');
  assert.ok(nuits(miami).every((n) => n >= 9 && n <= 12) && nuits(tokyo).every((n) => n === 14));
  assert.equal(nuits(tokyo).length, 3);
  assert.deepEqual(tokyo.nuits, { min: 14, max: 14 });
  const tard = await scanner({
    config: c,
    donnees,
    etat: { dernierDeals: '2027-07-23' },
    env: {},
    now: new Date('2027-07-23T05:00:00Z'),
    api: faux(700),
    envoi: async () => true,
    log() {},
  });
  assert.deepEqual(tard.erreurs, [], 'plus de départ possible : pas de plantage');
});

test('une clé refusée arrête le scan et garde les anciennes données', async () => {
  let appels = 0;
  const refuser = async () => {
    appels++;
    throw new ErreurBloquante('Clé SerpApi refusée');
  };
  const api = { ...faux(500), chercherDeals: refuser, chercherVilles: refuser };
  const avant = { destinations: {}, ailleurs: [] };
  const r = await scanner({ config, donnees: avant, etat: {}, env: {}, now, api, log() {} });
  assert.equal(appels, 2, 'les deux recherches parties ensemble, et plus rien après');
  assert.equal(r.donnees, avant);
  assert.equal(r.erreurs.length, 2);
});

test('après les vacances, le scan ne dépense plus rien', async () => {
  const api = { compte: () => assert.fail('aucun appel attendu') };
  const r = await scanner({
    config,
    donnees: null,
    etat: {},
    env: {},
    now: new Date('2027-07-25T05:00:00Z'),
    api,
    log() {},
  });
  assert.deepEqual(r.erreurs, []);
});

// Tokyo avec sa propre clé, comme dans config.json.
const avecTokyo = {
  ...config,
  tour: [['miami', 'los-angeles']],
  destinations: config.destinations.map((v) =>
    v.id === 'tokyo'
      ? {
          ...v,
          nuits: { min: 13, max: 15 },
          ideal: { depart: '2027-07-17', retour: '2027-07-31' },
          cle: 'CLE_TOKYO',
          rechercheMaxParScan: 2,
        }
      : v,
  ),
};
const espion = (plus = {}) => {
  const appels = [];
  const api = {
    ...faux(2000),
    chercherVilles: async (c, villes, { cle }, apiKey) => {
      appels.push({ villes: villes.map((v) => v.id).join('+'), cle, apiKey });
      return Object.fromEntries(
        villes.map((v) => [v.id, vol(2000 + appels.length, { historique: [{ jour, prix: 2000 }] })]),
      );
    },
    ...plus,
  };
  return { appels, api };
};
const lancer = (api, env, donnees = null, etat = {}, quand = now) =>
  scanner({ config: avecTokyo, donnees, etat, env, now: quand, api, envoi: async () => true, log() {} });

test('une ville qui a sa propre clé ne touche pas au quota des autres', async () => {
  const { appels, api } = espion();
  const r = await lancer(api, { SERPAPI_KEY: 'moi', CLE_TOKYO: 'ami' });
  const deTokyo = appels.filter((a) => a.villes === 'tokyo');
  assert.equal(deTokyo.length, 2, 'le maximum réglé pour cette ville');
  assert.ok(appels.every((a) => a.apiKey === (a.villes === 'tokyo' ? 'ami' : 'moi')));
  assert.equal(deTokyo[0].cle, '2027-07-17_2027-07-31', 'ses propres dates idéales en premier');
  assert.deepEqual(
    r.donnees.quotas.map((q) => [q.villes.join('+'), q.reste]),
    [
      ['Miami+Los Angeles', 250 - 1 - appels.length + 2],
      ['Tokyo', 248],
    ],
  );
  assert.deepEqual(r.donnees.destinations.tokyo.ideal, { depart: '2027-07-17', retour: '2027-07-31' });
  assert.equal(r.donnees.destinations.tokyo.suivi.cle, deTokyo[0].cle, "l'historique vient sans recherche en plus");
  assert.doesNotMatch(JSON.stringify(r), /"ami"|"moi"/, 'les clés ne sont jamais enregistrées');

  const beaucoup = espion();
  await lancer(beaucoup.api, { SERPAPI_KEY: 'moi', CLE_TOKYO: 'ami', RECHERCHES: '30' });
  const dates = beaucoup.appels.filter((a) => a.villes === 'tokyo').map((a) => a.cle);
  assert.equal(dates.length, 9);
  assert.equal(new Set(dates).size, 9, 'jamais deux fois la même date dans un scan');
});

test('sans sa clé, la ville est simplement absente', async () => {
  for (const env of [{ SERPAPI_KEY: 'moi' }, { SERPAPI_KEY: 'moi', CLE_TOKYO: '' }]) {
    const { appels, api } = espion();
    const r = await lancer(api, env);
    assert.deepEqual(Object.keys(r.donnees.destinations), ['miami', 'los-angeles']);
    assert.ok(appels.every((a) => a.villes !== 'tokyo'));
    assert.deepEqual(r.erreurs, []);
  }
});

test("une clé refusée n'empêche pas l'autre de marcher", async () => {
  const compte = (refusee) => async (cle) => {
    if (cle === refusee) throw new ErreurBloquante('Clé SerpApi refusée');
    return { total_searches_left: 250, plan_renewal_date: '2027-02-01' };
  };
  const env = { SERPAPI_KEY: 'moi', CLE_TOKYO: 'ami' };
  const sansAmi = await lancer(espion({ compte: compte('ami') }).api, env);
  assert.deepEqual(sansAmi.erreurs, ['Tokyo : Clé SerpApi refusée']);
  assert.ok(Object.keys(sansAmi.donnees.destinations.miami.paires).length);

  const sansMoi = await lancer(espion({ compte: compte('moi') }).api, env, sansAmi.donnees, sansAmi.etat);
  assert.deepEqual(sansMoi.erreurs, ['Miami et Los Angeles : Clé SerpApi refusée']);
  assert.ok(Object.keys(sansMoi.donnees.destinations.tokyo.paires).length);
  assert.deepEqual(sansMoi.donnees.destinations.miami.paires, sansAmi.donnees.destinations.miami.paires);
});

test("les logements utilisent seulement ce que les vols n'utiliseront pas d'ici le renouvellement", async () => {
  const quartier = (id) => ({ id, nom: id, centre: [0, 0] });
  const c = {
    ...avecTokyo,
    cleEnPlus: 'CLE_TOKYO',
    logement: { personnes: 2 },
    destinations: avecTokyo.destinations.map((v) => ({
      ...v,
      quartiers: v.id === 'los-angeles' ? undefined : [quartier(`${v.id}-a`), quartier(`${v.id}-b`)],
    })),
  };
  const env = { SERPAPI_KEY: 'moi', CLE_TOKYO: 'ami' };
  let demandes;
  const passer = async (quand, reste, avant, plus = {}) => {
    demandes = [];
    const chercher =
      (type) =>
      async ({ quartier, ville, sejour, personnes }, apiKey) => {
        demandes.push([type, ville.id, quartier.id, sejour.retour, personnes, apiKey].join(' '));
        return { nuit: 60, nombre: 12, exemples: [], page: null };
      };
    const { appels, api } = espion({
      compte: async () => ({ total_searches_left: reste, plan_renewal_date: '2027-02-01' }),
      chercherHotels: chercher('hotel'),
      chercherAirbnb: chercher('airbnb'),
      ...plus,
    });
    const { donnees = null, etat = {} } = avant ?? {};
    const options = { config: c, donnees, etat, env, now: new Date(quand), api, envoi: async () => true, log() {} };
    const r = await scanner(options);
    return { ...r, vols: appels.filter((a) => a.villes === 'tokyo').length };
  };
  const quartiers = (r) => r.donnees.destinations.miami.quartiers;

  // 22 jours : 88 recherches sont réservées aux vols de Tokyo, et ce scan en fait déjà 2.
  const un = await passer('2027-01-10T05:23:00Z', 93);
  assert.deepEqual(demandes, [
    'hotel miami miami-a 2027-07-27 2 ami',
    'airbnb miami miami-a 2027-07-27 2 ami',
    'hotel miami miami-b 2027-07-27 2 ami',
  ]);
  assert.equal(un.vols, 2, 'les vols de Tokyo ne perdent rien');
  assert.deepEqual(un.erreurs, []);
  const trouve = { nuit: 60, nombre: 12, exemples: [], page: null, vu: '2027-01-10T05:23:00.000Z' };
  assert.deepEqual(quartiers(un), [
    { id: 'miami-a', nom: 'miami-a', hotel: trouve, airbnb: trouve },
    { id: 'miami-b', nom: 'miami-b', hotel: trouve },
  ]);
  assert.deepEqual(un.donnees.destinations['los-angeles'].quartiers, []);
  const quota = { villes: ['Tokyo', 'les retours', 'les logements'], reste: 88, renouvellement: '2027-02-01' };
  assert.deepEqual(un.donnees.quotas[1], quota);

  const deux = await passer('2027-01-10T16:23:00Z', 200, un);
  assert.deepEqual(
    demandes.map((d) => d.split(' ').slice(0, 4).join(' ')).sort(),
    [
      'airbnb miami miami-b 2027-07-27',
      'airbnb tokyo tokyo-a 2027-07-31',
      'airbnb tokyo tokyo-b 2027-07-31',
      'hotel tokyo tokyo-a 2027-07-31',
      'hotel tokyo tokyo-b 2027-07-31',
    ],
  );
  const trois = await passer('2027-01-12T05:23:00Z', 200, deux);
  assert.equal(demandes.length, 0, 'pas deux fois dans la semaine');
  assert.deepEqual(quartiers(trois), quartiers(deux), 'les prix connus sont gardés');

  const panne = await passer('2027-01-18T05:23:00Z', 200, trois, {
    chercherAirbnb: async () => {
      demandes.push('airbnb');
      throw new Error('panne');
    },
  });
  assert.equal(demandes.filter((d) => d === 'airbnb').length, 1, "en panne : on n'insiste pas");
  assert.equal(demandes.length, 5, 'les hôtels continuent');
  assert.equal(quartiers(panne)[0].airbnb.nuit, 60, "l'ancien prix reste");
  assert.deepEqual(panne.erreurs, ['airbnb, miami-a : panne']);

  const juste = await passer('2027-01-26T05:23:00Z', 24, trois);
  assert.equal(demandes.length, 0, 'quota trop juste : les vols passent avant');
  assert.equal(juste.vols, 2);
});
