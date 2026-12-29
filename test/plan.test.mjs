import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { config, jour, lire, now } from './fixtures/aide.mjs';
import { budget, choisirPaire, fenetresDeals, paires } from '../scan/plan.mjs';
import { ajouter, ecart } from '../site/js/dates.js';

test('les réglages du site sont cohérents', () => {
  const c = lire('../../config.json');
  assert.deepEqual(
    [...new Set(c.tour.flat())].sort(),
    c.destinations
      .filter((v) => !v.cle)
      .map((v) => v.id)
      .sort(),
    'chaque ville sans clé à elle doit être dans "tour"',
  );
  for (const v of c.destinations)
    assert.ok(v.nom && v.seuil > 0 && v.arrivees.every((a) => /^[A-Z]{3}$/.test(a)), v.id);
  for (const groupe of c.tour) {
    const durees = groupe.map((id) => JSON.stringify(c.destinations.find((v) => v.id === id).nuits ?? c.nuits));
    assert.equal(new Set(durees).size, 1, 'des villes cherchées ensemble doivent avoir la même durée');
  }
  const workflow = readFileSync(new URL('../.github/workflows/filou.yml', import.meta.url), 'utf8');
  for (const { id, nuits = c.nuits, ideal = c.ideal, cle } of c.destinations) {
    assert.ok(
      paires({ fenetre: c.fenetre, nuits }).some((p) => p.cle === `${ideal.depart}_${ideal.retour}`),
      `${id} : les dates idéales doivent tenir dans la fenêtre`,
    );
    if (cle) assert.ok(workflow.includes(`${cle}: \${{ secrets.${cle} }}`), `${cle} doit être transmis au scan`);
  }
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
  let reste = 250;
  let d = '2027-01-01';
  while (d < '2027-02-01') {
    for (let i = 0; i < 2; i++)
      reste -= budget({ total_searches_left: reste, plan_renewal_date: '2027-02-01' }, config, d);
    d = ajouter(d, 1);
  }
  assert.ok(reste >= 0 && reste < 20, `reste ${reste}`);
  assert.equal(budget({ total_searches_left: 0, plan_renewal_date: null }, config, jour), 0);
  assert.ok(budget({ total_searches_left: 250, plan_renewal_date: null }, config, jour) >= 1);
  const c = {
    total_searches_left: 242,
    account_rate_limit_per_hour: 50,
    this_hour_searches: 8,
    plan_renewal_date: null,
  };
  assert.equal(budget(c, config, jour, 45), 42, 'la limite horaire passe avant la demande');
  assert.equal(budget({ ...c, this_hour_searches: 0 }, config, jour, 45), 45);
  assert.equal(budget({ ...c, this_hour_searches: 50 }, config, jour), 0);
});

test('ordre des recherches : dates idéales, meilleur prix, puis les plus anciennes', () => {
  const toutes = paires(config);
  const choisir = (...villes) => choisirPaire(toutes, villes, config, jour, now.getTime()).cle;
  const ideale = '2027-07-17_2027-07-27';
  const bon = '2027-07-20_2027-07-28';
  const frais = '2027-01-09T17:00:00Z';
  const vieux = '2027-01-08T05:00:00Z';
  assert.equal(choisir({}), ideale);
  assert.equal(choisir({ [ideale]: { prix: 700, vu: vieux }, [bon]: { prix: 500, vu: vieux } }), ideale);
  assert.equal(choisir({ [ideale]: { prix: 700, vu: frais }, [bon]: { prix: 500, vu: vieux } }), bon);
  const reste = choisir({ [ideale]: { prix: 700, vu: frais }, [bon]: { prix: 500, vu: frais } });
  assert.ok(reste !== ideale && reste !== bon);
  assert.equal(
    choisir({ [ideale]: { prix: 700, vu: frais } }, {}),
    ideale,
    'une ville jamais vue suffit à relancer la recherche',
  );
});

test('les trois villes sont couvertes sans oublier de dates', () => {
  const villes = Object.fromEntries(config.destinations.map((v) => [v.id, {}]));
  const toutes = paires(config);
  let t = now.getTime();
  let tour = 0;
  let jours = 0;
  const manque = () => Object.values(villes).some((v) => Object.keys(v).length < 52);
  for (; manque() && jours < 120; jours++, t += 86400000)
    for (let k = 0; k < 6; k++, tour++) {
      const groupe = config.tour[tour % config.tour.length].map((id) => villes[id]);
      const p = choisirPaire(toutes, groupe, config, '2027-01-10', t + k);
      for (const v of groupe) v[p.cle] = { prix: 600, vu: new Date(t + k).toISOString() };
    }
  assert.ok(!manque() && jours < 60, `${jours} jours`);
});

test('les dates attendues passent avant les autres, sauf si elles viennent d’être vérifiées', () => {
  const reglages = { fenetre: { debut: '2027-07-15', fin: '2027-07-31' }, nuits: { min: 10, max: 10 } };
  const toutes = paires(reglages);
  const ideal = { depart: '2027-07-17', retour: '2027-07-27' };
  const maintenant = Date.parse('2027-01-10T05:00:00Z');
  const connus = Object.fromEntries(toutes.map(({ cle }) => [cle, { prix: 700, vu: '2027-01-08T05:00:00Z' }]));
  connus['2027-07-17_2027-07-27'] = { prix: 600, vu: '2027-01-10T04:00:00Z' };
  connus['2027-07-15_2027-07-25'].vu = '2027-01-01T05:00:00Z';
  const choisir = (attendues) => choisirPaire(toutes, [connus], { ideal }, '2027-01-10', maintenant, attendues).cle;
  assert.equal(choisir(['2027-07-20_2027-07-30']), '2027-07-20_2027-07-30');
  assert.equal(choisir(['2027-07-17_2027-07-27']), '2027-07-15_2027-07-25');
});
