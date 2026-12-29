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
  assert.equal(envois.length, 1);
  assert.equal(envois[0].ailleurs.length, 1);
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
  const api = {
    ...faux(500),
    chercherDeals: async () => {
      appels++;
      throw new ErreurBloquante('Clé SerpApi refusée');
    },
    chercherVilles: async () => {
      appels++;
      return {};
    },
  };
  const avant = { destinations: {}, ailleurs: [] };
  const r = await scanner({ config, donnees: avant, etat: {}, env: {}, now, api, log() {} });
  assert.equal(appels, 1);
  assert.equal(r.donnees, avant);
  assert.equal(r.erreurs.length, 1);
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
