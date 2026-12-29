import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { chezToi, instant, instants } from '../site/js/heures.js';
import { terre } from '../site/js/monde.js';
import { adresseVol, lienOffre, lireAdresse } from '../site/js/offre.js';
import { contour, decouper } from '../site/js/sphere.js';

test("l'heure de la personne qui regarde est exacte, date comprise", () => {
  const direct = [{ depart: '2027-07-15 17:00', arrivee: '2027-07-15 20:50', duree: 590 }];
  const [v] = instants(direct, []);
  assert.equal(new Date(v.depart).toISOString(), '2027-07-15T15:00:00.000Z');
  assert.equal(chezToi(v.depart, direct[0].depart, 'Europe/Paris'), null, 'même heure : rien à ajouter');
  assert.equal(chezToi(v.arrivee, direct[0].arrivee, 'Europe/Paris'), '2027-07-16 02:50', 'le lendemain en France');
  assert.equal(chezToi(v.arrivee, direct[0].arrivee, 'America/New_York'), null);
  assert.equal(chezToi(v.depart, direct[0].depart, 'America/New_York'), '2027-07-15 11:00');
  assert.equal(chezToi(v.depart, direct[0].depart, 'Asia/Kolkata'), '2027-07-15 20:30');
  assert.equal(
    chezToi(v.arrivee + 7 * 60000, direct[0].arrivee, 'Europe/Paris'),
    null,
    'durée fausse : rien plutôt que faux',
  );
  assert.equal(
    new Date(instant('2027-01-15 17:00', 'Europe/Paris')).toISOString(),
    '2027-01-15T16:00:00.000Z',
    "heure d'hiver",
  );
  assert.deepEqual(instants([], []), []);
  const troue = instants([{ depart: '2027-07-15 10:00', duree: 60 }, { duree: 60 }], [{}]);
  assert.equal(troue[1].depart, null, 'escale inconnue : on ne devine pas');
});

test("le dos du globe : les continents s'arrêtent à l'horizon, quel que soit l'angle", () => {
  const RAD = Math.PI / 180;
  const formes = terre.map(contour);
  for (let lon = -180; lon < 180; lon += 30)
    for (const lat of [-60, 0, 34, 80]) {
      const [a, b] = [lon * RAD, lat * RAD];
      const tourner = (x, y, z) => {
        const [x1, z1] = [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
        return [x1, y * Math.cos(b) - z1 * Math.sin(b), y * Math.sin(b) + z1 * Math.cos(b)];
      };
      let aire = 0; // aire visible sur le disque, morceaux d'horizon compris
      for (const f of formes) {
        for (const m of decouper(f, tourner)) {
          for (let i = 0; i < m.pts.length; i += 2)
            assert.ok(Math.hypot(m.pts[i], m.pts[i + 1]) < 1.000001, 'rien ne sort du disque');
          assert.equal(m.entree === undefined, m.sortie === undefined, 'un morceau coupé a une entrée et une sortie');
          if (m.sortie !== undefined)
            for (const [bord, k] of [
              [m.entree, 0],
              [m.sortie, m.pts.length - 2],
            ]) {
              assert.ok(
                Math.hypot(m.pts[k] - Math.cos(bord), m.pts[k + 1] - Math.sin(bord)) < 1e-9,
                "les coupes sont sur l'horizon",
              );
            }
          for (let i = 0; i < m.pts.length; i += 2) {
            const j = (i + 2) % m.pts.length;
            aire += (m.pts[j] * m.pts[i + 1] - m.pts[i] * m.pts[j + 1]) / 2;
          }
        }
      }
      assert.ok(aire < 0.95 * Math.PI, `terre partout vue depuis ${lat}, ${lon}`);
    }
});

test("le lien d'une offre est identique, caractère par caractère, à une vraie adresse Google Flights", () => {
  // Adresse relevée sur Google Flights : New York → Londres, trois vols à l'aller déjà choisis, retour encore libre.
  const vrai =
    'CBwQAhqCARIKMjAyNy0wMS0xNiIfCgNKRksSCjIwMjctMDEtMTYaA1BETCoCUzQyAzI0NiIfCgNQREwSCjIwMjctMDEtMTcaA0xJUyoCUzQyAzEyMCIgCgNMSVMSCjIwMjctMDEtMTcaA0xIUioCVFAyBDEzNThqBwgBEgNKRktyBwgBEgNMSFIaHhIKMjAyNy0wMS0yM2oHCAESA0xIUnIHCAESA0pGS0ABSAFwAYIBCwj___________8BmAEB';
  const offre = {
    vols: [
      { de: 'JFK', vers: 'PDL', depart: '2027-01-16 21:00', numero: 'S4 246' },
      { de: 'PDL', vers: 'LIS', depart: '2027-01-17 08:00', numero: 'S4 120' },
      { de: 'LIS', vers: 'LHR', depart: '2027-01-17 14:00', numero: 'TP 1358' },
    ],
    depart: '2027-01-16',
    retour: '2027-01-23',
    departs: ['JFK'],
    arrivees: ['LHR'],
  };
  const tfs = (o) => new URL(lienOffre(o)).searchParams.get('tfs');
  assert.equal(tfs(offre), vrai);
  assert.equal(
    Buffer.from(tfs({ ...offre, voyageurs: 3 }), 'base64url').length,
    Buffer.from(vrai, 'base64url').length + 4,
    'deux voyageurs de plus',
  );
  assert.equal(lienOffre({ ...offre, vols: [] }, 'secours'), 'secours');
  assert.equal(
    lienOffre({ ...offre, vols: [{ ...offre.vols[0], numero: '?' }] }, 'secours'),
    'secours',
    'numéro illisible : on garde la recherche simple',
  );
});

test("l'adresse d'un vol partagé se relit, et rien d'autre ne passe", () => {
  const vols = [{ numero: 'JU 243' }, { numero: 'JU 502' }];
  const a = adresseVol('los-angeles', '2027-07-17_2027-07-29', vols);
  assert.equal(a, '#vol=los-angeles.2027-07-17_2027-07-29.JU243-JU502');
  assert.deepEqual(lireAdresse(a), { ville: 'los-angeles', cle: '2027-07-17_2027-07-29', code: 'JU243-JU502' });
  const b = adresseVol('los-angeles', '2027-07-17_2027-07-29', vols, [{ numero: 'BF 731' }]);
  assert.deepEqual(lireAdresse(b), { ...lireAdresse(a), retour: 'BF731' });
  for (const x of [
    '',
    '#dates',
    '#vol=miami',
    '#vol=miami.2027-07-17_2027-07-29.<img>',
    '#vol="].2027-07-17_2027-07-29.JU1',
  ])
    assert.equal(lireAdresse(x), null);
});

test('la page précharge tous ses modules, sauf ceux du globe', () => {
  // Sinon le navigateur les découvre un par un, et les prix s'affichent plus tard. Le globe vient après eux.
  const globe = ['globe.js', 'monde.js', 'sphere.js'];
  const site = new URL('../site/', import.meta.url);
  const page = readFileSync(new URL('index.html', site), 'utf8');
  const precharges = [...page.matchAll(/rel="modulepreload" href="js\/([\w-]+\.js)"/g)].map((m) => m[1]);
  assert.deepEqual(['app.js', ...globe, ...precharges].sort(), readdirSync(new URL('js/', site)).sort());
});

test('le compte à rebours du site suit les horaires de GitHub', () => {
  const lire = (chemin) => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf8');
  const deux = (n) => n.padStart(2, '0');
  const github = [...lire('.github/workflows/filou.yml').matchAll(/cron: "(\d+) (\d+) /g)].map(
    ([, min, h]) => `${deux(h)}:${deux(min)}`,
  );
  const site = /const SCANS = \[(.*)\]/.exec(lire('site/js/veille.js'))[1].match(/\d\d:\d\d/g);
  assert.deepEqual(site, github);
});
