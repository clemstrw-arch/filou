import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { budget, choisirPaires, fenetresDeals, paires } from '../scan/plan.mjs';
import { ErreurBloquante, lireDeals, lireVols } from '../scan/serpapi.mjs';
import { choisirAlertes, envoyer, messageDiscord } from '../scan/alertes.mjs';
import { scanner } from '../scan/scan.mjs';
import { ajouter, ecart } from '../scan/dates.mjs';

const lire = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const config = lire('../config.json');
const now = new Date('2027-01-10T05:00:00Z');
const jour = '2027-01-10';

test('toutes les paires tiennent dans la fenêtre et la durée', () => {
  const l = paires(config);
  assert.equal(l.length, 52);
  for (const p of l) {
    assert.ok(p.depart >= '2027-07-15' && p.retour <= '2027-07-31');
    assert.ok(ecart(p.depart, p.retour) >= 7 && ecart(p.depart, p.retour) <= 14);
  }
  assert.ok(l.some((p) => p.cle === '2027-07-17_2027-07-27'));
});

test('les fenêtres de deals ne dépassent jamais la date de fin', () => {
  const l = fenetresDeals(config, jour);
  assert.equal(l[0].debut, '2027-07-15');
  assert.equal(l.at(-1).fin, '2027-07-24');
  for (const f of l) assert.ok(ajouter(f.fin, f.max) <= '2027-07-31' && f.max >= f.min);
  assert.equal(fenetresDeals(config, '2027-07-24').length, 0);
});

test('le budget tient tout le mois, même sans date de renouvellement', () => {
  let reste = 250; let d = '2027-01-01';
  while (d < '2027-02-01') {
    for (let i = 0; i < 2; i++) reste -= budget({ total_searches_left: reste, plan_renewal_date: '2027-02-01' }, config, d);
    d = ajouter(d, 1);
  }
  assert.ok(reste >= 0 && reste < 20, `reste ${reste}`);
  assert.equal(budget({ total_searches_left: 0, plan_renewal_date: null }, config, jour), 0);
  assert.ok(budget({ total_searches_left: 250, plan_renewal_date: null }, config, jour) >= 1);
  const c = { total_searches_left: 242, account_rate_limit_per_hour: 50, this_hour_searches: 8, plan_renewal_date: null };
  assert.equal(budget(c, config, jour, 45), 42, 'la limite horaire passe avant la demande');
  assert.equal(budget({ ...c, this_hour_searches: 0 }, config, jour, 45), 45);
  assert.equal(budget({ ...c, this_hour_searches: 50 }, config, jour), 0);
});

test('les dates idéales puis le meilleur prix passent en premier', () => {
  const connues = {
    '2027-07-17_2027-07-27': { prix: 700, vu: '2027-01-08T05:00:00Z' },
    '2027-07-20_2027-07-28': { prix: 500, vu: '2027-01-09T05:00:00Z' },
  };
  const memeJour = (v) => Boolean(v) && v.startsWith(jour);
  const c = choisirPaires(paires(config), connues, 4, config, jour, memeJour).map((p) => p.cle);
  assert.deepEqual(c.slice(0, 2), ['2027-07-17_2027-07-27', '2027-07-20_2027-07-28']);
  assert.equal(new Set(c).size, 4);
  connues['2027-07-17_2027-07-27'].vu = '2027-01-10T05:00:00Z';
  assert.notEqual(choisirPaires(paires(config), connues, 1, config, jour, memeJour)[0].cle, '2027-07-17_2027-07-27');
});

test('toutes les dates sont vérifiées en dix jours au plus', () => {
  const connues = {}; const toutes = paires(config);
  let t = now.getTime();
  for (let d = 0; d < 10; d++) for (let s = 0; s < 2; s++) {
    const iso = new Date(t).toISOString();
    for (const p of choisirPaires(toutes, connues, s ? 4 : 3, config, iso.slice(0, 10), (v) => v?.slice(0, 10) === iso.slice(0, 10))) connues[p.cle] = { prix: 600, vu: iso };
    t += 43200000;
  }
  assert.equal(Object.keys(connues).length, 52);
});

test("lit la réponse d'exemple officielle de Google Flights", () => {
  const r = lireVols(lire('fixtures/vols.json'));
  assert.ok(r.prix > 0 && r.compagnie && r.de.length === 3 && r.vers.length === 3);
  assert.match(r.heure, /^\d\d:\d\d$/);
  assert.ok(r.lien.startsWith('https://www.google.com/'));
  assert.equal(r.habituel.length, 2);
  assert.deepEqual(lireVols({ vide: true }), { prix: null });
});

test("lit la réponse d'exemple officielle des deals", () => {
  const l = lireDeals(lire('fixtures/deals.json'));
  assert.equal(l.length, 3); // la doc en montre trois
  assert.equal(l[0].ville, 'São Vicente');
  assert.equal(l[0].remise, 77);
  assert.ok(l[0].image && l[0].lien);
  assert.equal(lireDeals({ deals: [{ ...lire('fixtures/deals.json').deals[0], flight_link: 'javascript:alert(1)', thumbnail: 'https://mechant.example/x.png' }] })[0].lien, null);
});

const vol = (prix, plus = {}) => ({ prix, compagnie: 'Test Air', escales: 0, duree: 600, de: 'CDG', vers: 'MIA', heure: '10:00', direct: null, habituel: null, lien: 'https://www.google.com/x', ...plus });

test('alerte sous le seuil, sans répéter, sauf nouvelle baisse', () => {
  const v = { ...vol(549), cle: 'a', depart: '2027-07-17', retour: '2027-07-27' };
  const choix = (prix, deja) => choisirAlertes({ miami: [{ ...v, prix }], ailleurs: [] }, deja, config, now.getTime()).miami.length;
  assert.equal(choix(650, {}), 0);
  assert.equal(choix(649, {}), 1);
  const hier = { miami_a: { prix: 549, quand: '2027-01-09T05:00:00Z' } };
  assert.equal(choix(545, hier), 0);
  assert.equal(choix(539, hier), 1);
  assert.equal(choix(549, { miami_a: { prix: 549, quand: '2027-01-01T05:00:00Z' } }), 1);
});

const faux = (prix, deals = []) => ({
  compte: async () => ({ total_searches_left: 250, plan_renewal_date: '2027-02-01' }),
  chercherMiami: async () => vol(prix),
  chercherDeals: async () => deals,
});
const deal = { ville: 'Lisbonne', pays: 'Portugal', prix: 60, prixMoyen: 200, remise: 70, depart: '2027-07-15', retour: '2027-07-24', de: 'ORY', vers: 'LIS', escales: 0, duree: 150, compagnie: 'Test Air', lien: null, image: null };

test('un scan complet garde les prix connus et prévient une seule fois', async () => {
  const envois = [];
  const envoi = async (c) => { envois.push(c); return true; };
  const a = await scanner({ config, donnees: null, etat: {}, env: {}, now, api: faux(500, [deal, { ...deal, vers: 'MIA' }]), envoi, log() {} });
  assert.equal(Object.keys(a.donnees.miami.paires).length, 4);
  assert.equal(a.donnees.ailleurs.length, 1);
  assert.deepEqual(a.donnees.miami.historique, [{ jour, prix: 500 }]);
  assert.equal(envois.length, 1);
  assert.equal(envois[0].ailleurs.length, 1);
  assert.doesNotMatch(JSON.stringify(a), /api_key/);
  const b = await scanner({ config, donnees: a.donnees, etat: a.etat, env: {}, now: new Date('2027-01-10T17:00:00Z'), api: faux(500), envoi, log() {} });
  assert.equal(b.donnees.ailleurs.length, 1, 'les deals du matin restent');
  assert.ok(Object.keys(b.donnees.miami.paires).length > 4);
});

test("une alerte qui n'est pas partie sera retentée", async () => {
  const envoi = async () => { throw new Error('Discord a répondu 500'); };
  const r = await scanner({ config, donnees: null, etat: {}, env: {}, now, api: faux(500), envoi, log() {} });
  assert.deepEqual(r.etat.alertes, {});
  assert.deepEqual(r.erreurs, ['Discord a répondu 500']);
  assert.ok(r.donnees, 'les prix sont gardés quand même');
});

test('une clé refusée arrête le scan et garde les anciennes données', async () => {
  let appels = 0;
  const api = { ...faux(500), chercherDeals: async () => { appels++; throw new ErreurBloquante('Clé SerpApi refusée'); }, chercherMiami: async () => { appels++; return vol(1); } };
  const avant = { miami: { paires: {}, historique: [] }, ailleurs: [] };
  const r = await scanner({ config, donnees: avant, etat: {}, env: {}, now, api, log() {} });
  assert.equal(appels, 1);
  assert.equal(r.donnees, avant);
  assert.equal(r.erreurs.length, 1);
});

test('après les vacances, le scan ne dépense plus rien', async () => {
  const api = { compte: () => assert.fail('aucun appel attendu') };
  const r = await scanner({ config, donnees: null, etat: {}, env: {}, now: new Date('2027-07-25T05:00:00Z'), api, log() {} });
  assert.deepEqual(r.erreurs, []);
});

test('le message Discord est lisible et respecte ses limites', async () => {
  const choix = { miami: [{ ...vol(500), ville: 'Miami', depart: '2027-07-17', retour: '2027-07-27' }], ailleurs: [deal] };
  const d = messageDiscord(choix);
  assert.ok(d.embeds.length <= 10);
  assert.match(d.content, /Miami à 500 €/);
  assert.match(d.embeds[0].description, /sam\. 17 juil\. → mar\. 27 juil\./);
  const long = { ...choix.miami[0], escales: 1, duree: 1400, direct: vol(787, { compagnie: 'Direct Air' }) };
  assert.match(messageDiscord({ miami: [long], ailleurs: [] }).embeds[0].description, /1 escale · 23 h 20\. En direct : 787 €, Direct Air/);
  assert.equal(await envoyer(choix, undefined), false);
  await assert.rejects(envoyer(choix, 'http://127.0.0.1:1/secret'), (e) => !e.message.includes('secret'));
});
