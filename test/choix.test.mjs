import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allersUtiles, parVille, voyagesUtiles } from '../site/js/choix.js';
import { alerteRetour, retourChoisi, retoursDe, tempsTotal, texteTrajets } from '../site/js/retour.js';

const cle = '2027-07-16_2027-07-30';
const vol = (prix, heures, escales) => ({ prix, duree: heures * 60, escales, cle });
const reglette = (vols) => voyagesUtiles(vols, cle).map((v) => v.prix);

test('au-delà de 100 € par heure gagnée, un vol sort de la réglette, même direct', () => {
  const tokyo = [vol(1089, 15.7, 1), vol(1146, 15.1, 1), vol(1504, 13.9, 0), vol(1563, 13.2, 0)];
  assert.deepEqual(reglette(tokyo), [1089, 1146]);
  assert.deepEqual(reglette([vol(600, 27, 1), vol(752, 10, 0), vol(2000, 9, 1)]), [600, 752]);
});

test('la réglette évite les crans inutiles', () => {
  assert.deepEqual(reglette([vol(752, 9.8, 0), vol(1112, 9.7, 0)]), [752], 'cinq minutes gagnées');
  assert.deepEqual(reglette([vol(600, 12, 1), vol(850, 11, 1), vol(900, 9, 0)]), [600, 900], '250 € pour deux heures');
  assert.deepEqual(reglette([vol(600, 10, 0), vol(700, 14, 1)]), [600], 'plus cher et plus long');
  assert.deepEqual(reglette([]), []);
});

const avecRetours = (v, ...retours) => {
  const choix = retours.map(([prix, heures]) => ({ prix, duree: heures * 60, vols: [], correspondances: [] }));
  return { ...v, retours: { prix: v.prix, choix } };
};

test('la règle compte le retour : un retour de 29 h fait revenir le direct', () => {
  const direct = avecRetours(vol(1504, 13.9, 0), [1504, 14.5]);
  const lent = avecRetours(vol(1146, 15.1, 1), [1146, 29]);
  assert.deepEqual(reglette([lent, direct]), [1146, 1504], '358 € pour presque 16 heures');
  const correct = avecRetours(vol(1146, 15.1, 1), [1146, 15.5]);
  assert.deepEqual(reglette([correct, direct]), [1146], '358 € pour 2 heures');
});

test('un même aller avec un retour plus rapide est un autre voyage, avec son prix', () => {
  const sas = avecRetours(vol(1146, 15, 1), [1146, 29], [1186, 17]);
  const [a, b] = voyagesUtiles([sas], cle);
  assert.deepEqual([a.prix, tempsTotal(a) / 60, b.prix, tempsTotal(b) / 60], [1146, 44, 1186, 32]);
  assert.equal(retourChoisi(b).prix, 1186);
  assert.deepEqual(
    retoursDe(b).map((r) => r.prix),
    [1146, 1186],
    'les prix des autres retours ne bougent pas',
  );
  assert.match(alerteRetour(a), /Pour 40\u00a0€ de plus/);
  assert.equal(alerteRetour(b), '');
  assert.equal(texteTrajets(b), 'Aller 15\u00a0h\u00a000, retour 17\u00a0h\u00a000');
  assert.equal(texteTrajets(vol(1146, 15, 1)), 'Aller 15\u00a0h\u00a000, retour à vérifier');
  assert.equal(tempsTotal(vol(1146, 15, 1)) / 60, 30, 'retour inconnu : compté aussi long que l’aller');
});

test('la réglette montre chaque aller une seule fois, avec son retour le moins cher', () => {
  const lufthansa = avecRetours({ ...vol(1133, 15.7, 1), vols: [{ numero: 'LH 1' }] }, [1133, 32]);
  const sas = avecRetours({ ...vol(1146, 15, 1), vols: [{ numero: 'SK 1' }] }, [1146, 29], [1186, 17]);
  const jal = { ...vol(1504, 13.9, 0), vols: [{ numero: 'JL 1' }] };
  const crans = allersUtiles([jal, sas, lufthansa], cle);
  assert.deepEqual(
    crans.map((v) => [v.vols[0].numero, v.prix]),
    [
      ['LH 1', 1133],
      ['SK 1', 1146],
      ['JL 1', 1504],
    ],
  );
  assert.equal(retoursDe(crans[1]).length, 2, 'les autres retours restent au choix');
  assert.deepEqual(allersUtiles([], cle), []);
});

test('un retour inconnu est supposé pareil que celui du même vol à d’autres dates', () => {
  const numeros = { vols: [{ numero: 'EI 525' }, { numero: 'EI 69' }] };
  const connu = avecRetours({ ...vol(808, 14.3, 1), ...numeros }, [808, 16]);
  const autresDates = { ...vol(808, 14.3, 1), ...numeros, cle: '2027-07-16_2027-07-31' };
  const [voyage, ...autres] = voyagesUtiles([autresDates, connu], autresDates.cle);
  assert.ok(retourChoisi(voyage), 'le vol déjà vérifié passe devant');
  assert.equal(autres.length, 0);
  assert.equal(Math.round(tempsTotal(voyagesUtiles([connu, { ...autresDates, prix: 700 }], cle)[0]) / 60), 30);
});

test('une ville trouvée à plusieurs dates ne donne qu’une carte, avec son meilleur plan en premier', () => {
  const plan = (ville, prix, pays = 'Italie') => ({ ville, pays, prix });
  const plans = [plan('Alghero', 81), plan('Rome', 90), plan('Alghero', 95), plan('Alghero', 70, 'Ailleurs')];
  assert.deepEqual(
    parVille(plans).map((dates) => dates.map((p) => p.prix)),
    [[81, 95], [90], [70]],
  );
  assert.deepEqual(parVille([]), []);
});
