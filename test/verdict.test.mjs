import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prixValise, valise } from '../site/js/valise.js';
import { prixHabituel, verdict } from '../site/js/verdict.js';

const base = { depart: '2027-07-17', seuil: 650, habituel: [710, 870], valise: 'payante', jour: '2026-12-29' };
const avis = (plus) => verdict({ ...base, ...plus });

test("j'achète : sous le seuil, sous le prix habituel, ou quand le départ approche", () => {
  assert.match(avis({ prix: 600 }).raison, /sous ton seuil de 650/);
  assert.match(avis({ prix: 655 }).raison, /55\u00a0€ de moins que le prix habituel/);
  assert.ok(avis({ prix: 900, jour: '2027-06-10' }).acheter, 'moins de 50 jours avant');
  assert.ok(avis({ prix: 740, jour: '2027-04-01' }).acheter, 'bonne période et bas des prix habituels');
  assert.match(avis({ prix: 600 }).raison, /prix de la valise/);
  assert.doesNotMatch(avis({ prix: 600, valise: 'comprise' }).raison, /valise/);
});

test("j'attends : trop tôt ou trop cher, avec les dates de la bonne période", () => {
  const tot = avis({ prix: 752 });
  assert.equal(tot.acheter, false);
  assert.equal(tot.raison, "Dans les prix habituels. C'est souvent moins cher entre le 6 mars et le 28 mai.");
  assert.match(avis({ prix: 1000 }).raison, /^130\u00a0€ au-dessus du prix habituel/);
  const pendant = avis({ prix: 860, jour: '2027-04-01' });
  assert.equal(pendant.acheter, false);
  assert.match(pendant.raison, /jusqu'au 28 mai/);
});

test('sans prix habituel connu, le verdict reste prudent', () => {
  for (const jour of ['2026-12-29', '2027-04-01']) {
    const { acheter, raison } = avis({ prix: 752, habituel: null, jour });
    assert.equal(acheter, false);
    assert.doesNotMatch(raison, /habituel|NaN|undefined/);
  }
});

test('le prix habituel vient de ces dates, sinon des plus proches', () => {
  const paires = {
    '2027-07-15_2027-07-25': { habituel: [1, 2] },
    '2027-07-18_2027-07-28': { habituel: [3, 4] },
    '2027-07-19_2027-07-29': { habituel: null },
  };
  assert.deepEqual(prixHabituel(paires, '2027-07-15_2027-07-25'), [1, 2]);
  assert.deepEqual(prixHabituel(paires, '2027-07-19_2027-07-29'), [3, 4]);
  assert.deepEqual(prixHabituel(paires, '2027-07-16_2027-07-26'), [1, 2]);
  assert.equal(prixHabituel({}, '2027-07-16_2027-07-26'), null);
});

test("la valise : un montant s'il est connu, sinon ce que dit Google, sinon rien", () => {
  const de = (compagnie, etat) => valise({ valise: etat, vols: [{ compagnie }] });
  assert.equal(de('French bee', 'payante').texte, 'Environ 140\u00a0€ en plus, aller-retour');
  assert.ok(de('French bee', 'payante').lien.url.startsWith('https://www.frenchbee.com/'));
  assert.deepEqual(de('French bee', 'comprise'), { texte: 'Comprise' });
  assert.equal(de('Tap Air Portugal', 'payante').texte, 'En supplément');
  assert.deepEqual(de('LOT', 'payante'), { texte: 'En supplément' });
  assert.deepEqual(de('LOT', null), { texte: null });
  assert.equal(de('Air Serbia', null).texte, 'À vérifier');

  const prix = (compagnie, etat) => prixValise({ valise: etat, vols: [{ compagnie }] });
  assert.equal(prix('French bee', null), 140);
  assert.equal(prix('French bee', 'comprise'), 0);
  assert.equal(prix('Tap Air Portugal', 'payante'), null, 'inconnu ne veut pas dire gratuit');
});
