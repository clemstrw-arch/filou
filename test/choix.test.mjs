import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crans } from '../site/js/choix.js';

const cle = '2027-07-16_2027-07-30';
const vol = (prix, heures, escales) => ({ prix, duree: heures * 60, escales, cle });
const reglette = (vols) => crans(vols, cle).map((v) => v.prix);

test("la réglette va toujours jusqu'au direct et au vol le plus rapide, même chers", () => {
  const tokyo = [vol(1089, 15.7, 1), vol(1146, 15.1, 1), vol(1504, 13.9, 0), vol(1563, 13.2, 0), vol(1604, 13.2, 0)];
  assert.deepEqual(reglette(tokyo), [1089, 1146, 1504, 1563]);
  assert.deepEqual(reglette([vol(600, 27, 1), vol(752, 10, 0), vol(2000, 9, 1)]), [600, 752, 2000]);
});

test('la réglette évite les crans inutiles', () => {
  assert.deepEqual(reglette([vol(752, 9.8, 0), vol(1112, 9.7, 0)]), [752], 'cinq minutes gagnées');
  assert.deepEqual(reglette([vol(600, 12, 1), vol(900, 11, 1), vol(950, 9, 0)]), [600, 950], '300 € pour une heure');
  assert.deepEqual(reglette([vol(600, 10, 0), vol(700, 14, 1)]), [600], 'plus cher et plus long');
  assert.deepEqual(reglette([]), []);
});
