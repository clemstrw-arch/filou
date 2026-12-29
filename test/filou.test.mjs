import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { budget, choisirPaire, fenetresDeals, paires } from '../scan/plan.mjs';
import { ErreurBloquante, lireDeals, lireVols } from '../scan/serpapi.mjs';
import { choisirAlertes, envoyer, messageDiscord } from '../scan/alertes.mjs';
import { scanner } from '../scan/scan.mjs';
import { ajouter, ecart } from '../scan/dates.mjs';
import { chezToi, instant, instants } from '../site/js/heures.js';
import { contour, decouper } from '../site/js/globe.js';
import { adresseVol, lienOffre, lireAdresse } from '../site/js/offre.js';
import { terre } from '../site/js/monde.js';

const lire = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const config = lire('fixtures/config.json'); // figée : changer un réglage ne doit pas casser les tests
const now = new Date('2027-01-10T05:00:00Z');
const jour = '2027-01-10';

test('les réglages du site sont cohérents', () => {
  const c = lire('../config.json');
  assert.deepEqual([...new Set(c.tour.flat())].sort(), c.destinations.map((v) => v.id).sort(), 'chaque ville doit être dans "tour"');
  for (const v of c.destinations) assert.ok(v.nom && v.seuil > 0 && v.arrivees.every((a) => /^[A-Z]{3}$/.test(a)), v.id);
  for (const groupe of c.tour) {
    const durees = groupe.map((id) => JSON.stringify(c.destinations.find((v) => v.id === id).nuits ?? c.nuits));
    assert.equal(new Set(durees).size, 1, 'des villes cherchées ensemble doivent avoir la même durée');
  }
  assert.ok(paires(c).some((p) => p.cle === `${c.ideal.depart}_${c.ideal.retour}`), 'les dates idéales doivent tenir dans la fenêtre');
});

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

test('ordre des recherches : dates idéales, meilleur prix, puis les plus anciennes', () => {
  const toutes = paires(config);
  const choisir = (...villes) => choisirPaire(toutes, villes, config, jour, now.getTime()).cle;
  const ideale = '2027-07-17_2027-07-27'; const bon = '2027-07-20_2027-07-28';
  const frais = '2027-01-09T17:00:00Z'; const vieux = '2027-01-08T05:00:00Z';
  assert.equal(choisir({}), ideale);
  assert.equal(choisir({ [ideale]: { prix: 700, vu: vieux }, [bon]: { prix: 500, vu: vieux } }), ideale);
  assert.equal(choisir({ [ideale]: { prix: 700, vu: frais }, [bon]: { prix: 500, vu: vieux } }), bon);
  const reste = choisir({ [ideale]: { prix: 700, vu: frais }, [bon]: { prix: 500, vu: frais } });
  assert.ok(reste !== ideale && reste !== bon);
  assert.equal(choisir({ [ideale]: { prix: 700, vu: frais } }, {}), ideale, 'une ville jamais vue suffit à relancer la recherche');
});

test('les trois villes sont couvertes sans oublier de dates', () => {
  const villes = Object.fromEntries(config.destinations.map((v) => [v.id, {}])); const toutes = paires(config);
  let t = now.getTime(); let tour = 0; let jours = 0;
  const manque = () => Object.values(villes).some((v) => Object.keys(v).length < 52);
  for (; manque() && jours < 120; jours++, t += 86400000) for (let k = 0; k < 6; k++, tour++) {
    const groupe = config.tour[tour % config.tour.length].map((id) => villes[id]);
    const p = choisirPaire(toutes, groupe, config, '2027-01-10', t + k);
    for (const v of groupe) v[p.cle] = { prix: 600, vu: new Date(t + k).toISOString() };
  }
  assert.ok(!manque() && jours < 60, `${jours} jours`);
});

test("lit la réponse d'exemple officielle de Google Flights", () => {
  const r = lireVols(lire('fixtures/vols.json'), ['AUS']);
  assert.ok(r.prix > 0 && r.compagnie && r.de.length === 3 && r.vers.length === 3);
  assert.match(r.heure, /^\d\d:\d\d$/);
  assert.ok(r.lien.startsWith('https://www.google.com/'));
  assert.equal(r.habituel.length, 2);
  assert.deepEqual(lireVols({ vide: true }, ['AUS']), { prix: null });
  assert.deepEqual(lireVols(lire('fixtures/vols.json'), ['MIA']), { prix: null }, "une autre ville n'est pas confondue");
});

test("lit la réponse d'exemple officielle des deals", () => {
  const l = lireDeals(lire('fixtures/deals.json'));
  assert.equal(l.length, 3); // la doc en montre trois
  assert.equal(l[0].ville, 'São Vicente');
  assert.equal(l[0].remise, 77);
  assert.ok(l[0].image && l[0].lien);
  assert.equal(lireDeals({ deals: [{ ...lire('fixtures/deals.json').deals[0], flight_link: 'javascript:alert(1)', thumbnail: 'https://mechant.example/x.png' }] })[0].lien, null);
});

const vol = (prix, plus = {}) => ({ options: [], prix, compagnie: 'Test Air', escales: 0, duree: 600, de: 'CDG', vers: 'MIA', heure: '10:00', direct: null, habituel: null, lien: 'https://www.google.com/x', ...plus });

test('alerte sous le seuil, sans répéter, sauf nouvelle baisse', () => {
  const v = { ...vol(549), id: 'miami_a', ville: 'Miami', seuil: 650, depart: '2027-07-17', retour: '2027-07-27' };
  const choix = (prix, deja) => choisirAlertes({ suivies: [{ ...v, prix }], ailleurs: [] }, deja, config, now.getTime()).suivies.length;
  assert.equal(choix(650, {}), 0);
  assert.equal(choix(649, {}), 1);
  const hier = { miami_a: { prix: 549, quand: '2027-01-09T05:00:00Z' } };
  assert.equal(choix(545, hier), 0);
  assert.equal(choix(539, hier), 1);
  assert.equal(choix(549, { miami_a: { prix: 549, quand: '2027-01-01T05:00:00Z' } }), 1);
});

const faux = (prix, deals = []) => ({
  compte: async () => ({ total_searches_left: 250, plan_renewal_date: '2027-02-01' }),
  chercherVilles: async (c, villes) => Object.fromEntries(villes.map((v) => [v.id, vol(prix, { vers: v.arrivees[0] })])),
  chercherDeals: async () => deals,
});
const deal = { ville: 'Lisbonne', pays: 'Portugal', prix: 60, prixMoyen: 200, remise: 70, depart: '2027-07-15', retour: '2027-07-24', de: 'ORY', vers: 'LIS', escales: 0, duree: 150, compagnie: 'Test Air', lien: null, image: null };

test('un scan complet garde les prix connus et prévient une seule fois', async () => {
  const envois = [];
  const envoi = async (c) => { envois.push(c); return true; };
  const a = await scanner({ config, donnees: null, etat: {}, env: {}, now, api: faux(500, [deal, { ...deal, vers: 'MIA' }]), envoi, log() {} });
  assert.equal(Object.keys(a.donnees.destinations.miami.paires).length, 3);
  assert.equal(Object.keys(a.donnees.destinations['los-angeles'].paires).length, 3);
  assert.equal(Object.keys(a.donnees.destinations.tokyo.paires).length, 1);
  assert.equal(a.donnees.ailleurs.length, 1);
  assert.deepEqual(a.donnees.destinations.tokyo.historique, [{ jour, prix: 500 }]);
  assert.equal(envois.length, 1);
  assert.equal(envois[0].ailleurs.length, 1);
  assert.doesNotMatch(JSON.stringify(a), /api_key/);
  const b = await scanner({ config, donnees: a.donnees, etat: a.etat, env: {}, now: new Date('2027-01-10T17:00:00Z'), api: faux(500), envoi, log() {} });
  assert.equal(b.donnees.ailleurs.length, 1, 'les deals du matin restent');
  assert.ok(Object.keys(b.donnees.destinations.miami.paires).length > 3);
  assert.deepEqual(Object.keys(b.donnees.destinations), ['miami', 'los-angeles', 'tokyo']);
});

test("une alerte qui n'est pas partie sera retentée", async () => {
  const envoi = async () => { throw new Error('Discord a répondu 500'); };
  const r = await scanner({ config, donnees: null, etat: {}, env: {}, now, api: faux(500), envoi, log() {} });
  assert.deepEqual(r.etat.alertes, {});
  assert.deepEqual(r.erreurs, ['Discord a répondu 500']);
  assert.ok(r.donnees, 'les prix sont gardés quand même');
});

test('le prix habituel et les prix déjà connus sont conservés', async () => {
  const donnees = { destinations: { miami: { paires: { '2027-07-17_2027-07-27': { ...vol(700), habituel: [710, 870], vu: '2027-01-01T05:00:00Z' } }, historique: [{ jour: '2027-01-01', prix: 700 }] } }, ailleurs: [] };
  const r = await scanner({ config, donnees, etat: {}, env: {}, now, api: faux(690), envoi: async () => true, log() {} });
  assert.deepEqual(r.donnees.destinations.miami.paires['2027-07-17_2027-07-27'].habituel, [710, 870]);
  assert.equal(r.donnees.destinations.miami.historique.length, 2);
});

test('chaque ville peut avoir sa propre durée', async () => {
  const c = { ...config, destinations: config.destinations.map((v) => ({ ...v, nuits: v.id === 'tokyo' ? { min: 14, max: 14 } : { min: 9, max: 12 } })) };
  const connu = (prix) => ({ ...vol(prix), vu: '2027-01-01T05:00:00Z' });
  const donnees = { destinations: { miami: { paires: { '2027-07-17_2027-07-25': connu(400), '2027-07-17_2027-07-29': connu(600) }, historique: [] } }, ailleurs: [] };
  const r = await scanner({ config: c, donnees, etat: {}, env: { RECHERCHES: '30' }, now, api: faux(700), envoi: async () => true, log() {} });
  const { miami, tokyo } = r.donnees.destinations;
  const nuits = (v) => Object.keys(v.paires).map((k) => ecart(k.slice(0, 10), k.slice(11)));
  assert.ok(!miami.paires['2027-07-17_2027-07-25'], 'un prix hors durée disparaît');
  assert.ok(nuits(miami).every((n) => n >= 9 && n <= 12) && nuits(tokyo).every((n) => n === 14));
  assert.equal(nuits(tokyo).length, 3);
  assert.deepEqual(tokyo.nuits, { min: 14, max: 14 });
  const tard = await scanner({ config: c, donnees, etat: { dernierDeals: '2027-07-23' }, env: {}, now: new Date('2027-07-23T05:00:00Z'), api: faux(700), envoi: async () => true, log() {} });
  assert.deepEqual(tard.erreurs, [], 'plus de départ possible : pas de plantage');
});

test('garde les détails des vols et écarte ceux qui sont plus chers et plus longs', () => {
  const v = (price, total_duration, n = 1) => ({ price, total_duration, flights: Array.from({ length: n }, (_, i) => ({ airline: 'A', duration: 60, departure_airport: { id: i ? 'BEG' : 'CDG', time: '2027-07-17 10:00' }, arrival_airport: { id: i === n - 1 ? 'MIA' : 'BEG', time: '2027-07-17 20:00' } })) });
  const r = lireVols({ best_flights: [v(752, 590), v(700, 1400, 2)], other_flights: [v(600, 1615, 2), v(655, 950, 2), v(800, 580)] }, ['MIA']);
  assert.deepEqual(r.options.map((o) => o.prix), [600, 655, 752], '10 minutes de moins ne valent pas 48 € de plus');
  assert.deepEqual(lireVols({ best_flights: [v(815, 860, 2), v(1152, 695)] }, ['MIA']).options.map((o) => o.prix), [815, 1152], 'le direct reste toujours');
  assert.equal(r.prix, 600); assert.equal(r.direct.prix, 752);
  const o = lireVols(lire('fixtures/vols.json'), ['AUS']).options[0];
  assert.equal(o.vols.length, o.escales + 1);
  assert.equal(o.correspondances.length, o.escales);
  assert.ok(o.co2.kg > 0 && o.vols[0].avion && o.vols[0].logo && o.arrivee.length === 16);
  assert.ok(o.vols.every((x) => x.services.every((e) => !/carbon|legroom/i.test(e))));
});

test('une clé refusée arrête le scan et garde les anciennes données', async () => {
  let appels = 0;
  const api = { ...faux(500), chercherDeals: async () => { appels++; throw new ErreurBloquante('Clé SerpApi refusée'); }, chercherVilles: async () => { appels++; return {}; } };
  const avant = { destinations: {}, ailleurs: [] };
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
  const choix = { suivies: [{ ...vol(500), ville: 'Miami', depart: '2027-07-17', retour: '2027-07-27' }], ailleurs: [deal] };
  const d = messageDiscord(choix);
  assert.ok(d.embeds.length <= 10);
  assert.match(d.content, /Miami à 500 €/);
  assert.match(d.embeds[0].description, /sam\. 17 juil\. → mar\. 27 juil\./);
  const long = { ...choix.suivies[0], escales: 1, duree: 1400, direct: vol(787, { compagnie: 'Direct Air' }) };
  assert.match(messageDiscord({ suivies: [long], ailleurs: [] }).embeds[0].description, /1 escale · 23 h 20\. En direct : 787 €, Direct Air/);
  assert.equal(await envoyer(choix, undefined), false);
  await assert.rejects(envoyer(choix, 'http://127.0.0.1:1/secret'), (e) => !e.message.includes('secret'));
});

test("l'heure de la personne qui regarde est exacte, date comprise", () => {
  const direct = [{ depart: '2027-07-15 17:00', arrivee: '2027-07-15 20:50', duree: 590 }];
  const [v] = instants(direct, []);
  assert.equal(new Date(v.depart).toISOString(), '2027-07-15T15:00:00.000Z');
  assert.equal(chezToi(v.depart, direct[0].depart, 'Europe/Paris'), null, 'même heure : rien à ajouter');
  assert.equal(chezToi(v.arrivee, direct[0].arrivee, 'Europe/Paris'), '2027-07-16 02:50', 'le lendemain en France');
  assert.equal(chezToi(v.arrivee, direct[0].arrivee, 'America/New_York'), null);
  assert.equal(chezToi(v.depart, direct[0].depart, 'America/New_York'), '2027-07-15 11:00');
  assert.equal(chezToi(v.depart, direct[0].depart, 'Asia/Kolkata'), '2027-07-15 20:30');
  assert.equal(chezToi(v.arrivee + 7 * 60000, direct[0].arrivee, 'Europe/Paris'), null, 'durée fausse : rien plutôt que faux');
  assert.equal(new Date(instant('2027-01-15 17:00', 'Europe/Paris')).toISOString(), '2027-01-15T16:00:00.000Z', 'heure d\'hiver');
  assert.deepEqual(instants([], []), []);
  const troue = instants([{ depart: '2027-07-15 10:00', duree: 60 }, { duree: 60 }], [{}]);
  assert.equal(troue[1].depart, null, 'escale inconnue : on ne devine pas');
});

test("le dos du globe : les continents s'arrêtent à l'horizon, quel que soit l'angle", () => {
  const RAD = Math.PI / 180;
  const formes = terre.map(contour);
  for (let lon = -180; lon < 180; lon += 30) for (const lat of [-60, 0, 34, 80]) {
    const [a, b] = [lon * RAD, lat * RAD];
    const tourner = (x, y, z) => {
      const [x1, z1] = [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
      return [x1, y * Math.cos(b) - z1 * Math.sin(b), y * Math.sin(b) + z1 * Math.cos(b)];
    };
    let aire = 0; // aire visible sur le disque, morceaux d'horizon compris
    for (const f of formes) {
      for (const m of decouper(f, tourner)) {
        for (let i = 0; i < m.pts.length; i += 2) assert.ok(Math.hypot(m.pts[i], m.pts[i + 1]) < 1.000001, 'rien ne sort du disque');
        assert.equal(m.entree === undefined, m.sortie === undefined, 'un morceau coupé a une entrée et une sortie');
        if (m.sortie !== undefined) for (const [bord, k] of [[m.entree, 0], [m.sortie, m.pts.length - 2]]) {
          assert.ok(Math.hypot(m.pts[k] - Math.cos(bord), m.pts[k + 1] - Math.sin(bord)) < 1e-9, "les coupes sont sur l'horizon");
        }
        for (let i = 0; i < m.pts.length; i += 2) { const j = (i + 2) % m.pts.length; aire += (m.pts[j] * m.pts[i + 1] - m.pts[i] * m.pts[j + 1]) / 2; }
      }
    }
    assert.ok(aire < 0.95 * Math.PI, `terre partout vue depuis ${lat}, ${lon}`);
  }
});

test("le lien d'une offre est identique, caractère par caractère, à une vraie adresse Google Flights", () => {
  // Adresse relevée sur Google Flights : New York → Londres, trois vols à l'aller déjà choisis, retour encore libre.
  const vrai = 'CBwQAhqCARIKMjAyNy0wMS0xNiIfCgNKRksSCjIwMjctMDEtMTYaA1BETCoCUzQyAzI0NiIfCgNQREwSCjIwMjctMDEtMTcaA0xJUyoCUzQyAzEyMCIgCgNMSVMSCjIwMjctMDEtMTcaA0xIUioCVFAyBDEzNThqBwgBEgNKRktyBwgBEgNMSFIaHhIKMjAyNy0wMS0yM2oHCAESA0xIUnIHCAESA0pGS0ABSAFwAYIBCwj___________8BmAEB';
  const offre = {
    vols: [
      { de: 'JFK', vers: 'PDL', depart: '2027-01-16 21:00', numero: 'S4 246' },
      { de: 'PDL', vers: 'LIS', depart: '2027-01-17 08:00', numero: 'S4 120' },
      { de: 'LIS', vers: 'LHR', depart: '2027-01-17 14:00', numero: 'TP 1358' },
    ],
    depart: '2027-01-16', retour: '2027-01-23', departs: ['JFK'], arrivees: ['LHR'],
  };
  const tfs = (o) => new URL(lienOffre(o)).searchParams.get('tfs');
  assert.equal(tfs(offre), vrai);
  assert.equal(Buffer.from(tfs({ ...offre, voyageurs: 3 }), 'base64url').length, Buffer.from(vrai, 'base64url').length + 4, 'deux voyageurs de plus');
  assert.equal(lienOffre({ ...offre, vols: [] }, 'secours'), 'secours');
  assert.equal(lienOffre({ ...offre, vols: [{ ...offre.vols[0], numero: '?' }] }, 'secours'), 'secours', 'numéro illisible : on garde la recherche simple');
});

test("l'adresse d'un vol partagé se relit, et rien d'autre ne passe", () => {
  const vols = [{ numero: 'JU 243' }, { numero: 'JU 502' }];
  const a = adresseVol('los-angeles', '2027-07-17_2027-07-29', vols);
  assert.equal(a, '#vol=los-angeles.2027-07-17_2027-07-29.JU243-JU502');
  assert.deepEqual(lireAdresse(a), { ville: 'los-angeles', cle: '2027-07-17_2027-07-29', code: 'JU243-JU502' });
  for (const x of ['', '#dates', '#vol=miami', '#vol=miami.2027-07-17_2027-07-29.<img>', '#vol="].2027-07-17_2027-07-29.JU1']) assert.equal(lireAdresse(x), null);
});

test("Discord : les liens de l'offre et de Filou, sans jamais dépasser 6 000 caractères", () => {
  const lien = `https://www.google.com/${'x'.repeat(420)}`;
  const v = { ...vol(500), ville: 'Miami', depart: '2027-07-17', retour: '2027-07-27', lien, page: 'https://exemple.github.io/filou/#vol=miami.2027-07-17_2027-07-27.JU243' };
  const d = messageDiscord({ suivies: Array(6).fill(v), ailleurs: Array(4).fill({ ...deal, lien }) });
  assert.ok(d.embeds[0].description.endsWith(`[Voir l'offre](${lien}) · [Voir sur Filou](${v.page})`));
  assert.ok(d.embeds.every((e) => e.url === lien), 'le titre mène toujours à une offre');
  assert.ok(d.embeds.reduce((n, e) => n + e.title.length + e.description.length, 0) < 6000);
});
