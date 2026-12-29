import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trier } from '../site/js/choix.js';
import { adresseDuel, champion, comparer, lireDuel, resultat } from '../site/js/match.js';
import { referenceDe, retrouver } from '../site/js/retour.js';

const vol = (prix, heures, numero, plus) => ({
  prix,
  duree: heures * 60,
  cle: '2027-07-17_2027-07-29',
  vols: [{ numero }],
  ...plus,
});
const retours = (prix, ...choix) => ({
  prix,
  choix: choix.map(([p, heures, numero]) => ({ prix: p, duree: heures * 60, vols: [{ numero }], correspondances: [] })),
});

test('le duel compte le prix du vol et du logement, sans la valise', () => {
  const direct = vol(752, 10, 'BF 720', { valise: 'payante' });
  const seul = champion(direct, { habituel: [710, 870] });
  assert.deepEqual([seul.total, seul.nuits, seul.logement, seul.ecartHabituel], [752, 12, null, -5]);
  assert.equal(champion(direct).ecartHabituel, null);
});

test('le duel retrouve le vol choisi, même si son prix ou son retour a changé', () => {
  const avant = [
    vol(600, 27, 'JU 243'),
    vol(1146, 15, 'SK 564', { retours: retours(1146, [1146, 29, 'SK 984'], [1186, 17, 'SK 986']) }),
  ];
  const voyages = trier(avant, '2027-07-17_2027-07-27');
  assert.deepEqual(
    voyages.map(({ prix }) => prix),
    [600, 1146, 1186],
  );
  const [lent, , rapide] = voyages.map(referenceDe);
  assert.equal(lent, '2027-07-17_2027-07-29.JU243');
  assert.equal(rapide, '2027-07-17_2027-07-29.SK564.SK986');
  assert.equal(retrouver(voyages, rapide).prix, 1186, 'le même aller avec le retour choisi');

  const apres = trier(
    [vol(640, 27, 'JU 243', { retours: retours(640, [655, 14, 'JU 502']) }), vol(1200, 15, 'SK 564')],
    '2027-07-17_2027-07-27',
  );
  assert.equal(retrouver(apres, lent).prix, 655, 'son retour est connu maintenant');
  assert.equal(retrouver(apres, rapide).prix, 1200, 'son retour a disparu : on garde l’aller');
  assert.equal(retrouver(apres, '2027-07-17_2027-07-29.JU2'), undefined, 'un autre vol qui commence pareil');
});

const fiche = (total, trajet, ecartHabituel, sens = 'aller') => ({ total, trajet, ecartHabituel, sens });
const noms = ['Miami', 'Tokyo'];

test('le duel compte les points et explique le résultat', () => {
  const [a, b] = [fiche(892, 590, -5), fiche(1326, 905, -3)];
  assert.deepEqual(comparer(a, b), {
    gagnants: { prix: 0, trajet: 0, affaire: 0 },
    score: [3, 0],
    vainqueur: 0,
  });
  assert.deepEqual(resultat([a, b], noms), {
    titre: 'Miami gagne',
    raison: "434\u00a0€ de moins, 5\u00a0h\u00a015 de moins à l'aller et une meilleure affaire.",
  });
  const partage = resultat([fiche(1326, 590, 4), fiche(892, 905, -5)], noms);
  assert.equal(partage.titre, 'Tokyo gagne');
  assert.equal(
    partage.raison,
    "434\u00a0€ de moins et une meilleure affaire. Miami garde un avantage\u00a0: 5\u00a0h\u00a015 de moins à l'aller.",
  );
});

test("moins d'une heure gagnée s'écrit en minutes", () => {
  assert.match(resultat([fiche(900, 860, 0), fiche(1300, 905, 0)], noms).raison, /45\u00a0min de moins à l'aller/);
});

test("le duel compare l'aller ou le retour, au choix", () => {
  const [connu] = trier(
    [vol(752, 10, 'BF 720', { retours: retours(752, [752, 9, 'BF 721']) })],
    '2027-07-17_2027-07-27',
  );
  assert.equal(champion(connu).trajet, 600);
  assert.equal(champion(connu, { sens: 'retour' }).trajet, 540);
  const inconnu = champion(vol(752, 10, 'BF 720'), { sens: 'retour' });
  assert.equal(inconnu.trajet, null);
  const vols = [champion(connu, { sens: 'retour' }), inconnu];
  assert.equal(comparer(...vols).gagnants.trajet, null, 'retour inconnu : pas de point');
  assert.match(
    resultat([fiche(900, 540, 0, 'retour'), fiche(1300, 960, 0, 'retour')], noms).raison,
    /7\u00a0h\u00a000 de moins au retour/,
  );
});

test("l'hôtel compte les vraies nuits sur place : un vol pour Tokyo arrive le lendemain", () => {
  const cle = '2027-07-16_2027-07-31';
  const tokyo = vol(1186, 15, 'SK 564', { cle, arrivee: '2027-07-17 07:55' });
  const avec = champion(tokyo, { nuitee: 50 });
  assert.deepEqual([avec.nuits, avec.logement, avec.total], [14, 700, 1186 + 700]);
  const memeJour = vol(752, 10, 'BF 720', { cle, arrivee: '2027-07-16 20:50' });
  assert.equal(champion(memeJour, { nuitee: 50 }).nuits, 15);
  const sans = champion(tokyo);
  assert.deepEqual([sans.nuits, sans.logement, sans.total], [14, null, 1186]);
});

test('le duel accepte une égalité et un prix habituel inconnu', () => {
  assert.deepEqual(resultat([fiche(800, 900, null), fiche(900, 600, -5)], noms), {
    titre: 'Égalité',
    raison: "Miami\u00a0: 100\u00a0€ de moins. Tokyo\u00a0: 5\u00a0h\u00a000 de moins à l'aller.",
  });
  assert.equal(resultat([fiche(800, 600, 0), fiche(800, 600, 0)], noms).raison, 'Rien ne les sépare.');
});

test("le lien d'un duel rouvre les mêmes villes et les mêmes vols", () => {
  const villes = ['miami', 'los-angeles'];
  const reference = '2027-07-16_2027-07-29.SK564-SK983.SK984-SK563';
  for (const logement of ['hotel', 'airbnb', 'aucun']) {
    for (const quartiers of [
      ['south-beach', 'shinjuku'],
      [undefined, 'shinjuku'],
      [undefined, undefined],
    ]) {
      for (const sens of ['aller', 'retour']) {
        for (const vols of [
          [reference, reference],
          [undefined, reference],
          [undefined, undefined],
        ]) {
          const choix = { logement, quartiers, sens, vols };
          assert.deepEqual(lireDuel(adresseDuel(villes, choix)), { villes, ...choix });
        }
      }
    }
  }
  const ancien = lireDuel('#duel=miami_brickell.tokyo.sans-valise.airbnb.retour.direct');
  assert.deepEqual([ancien.villes, ancien.logement, ancien.sens], [['miami', 'tokyo'], 'airbnb', 'retour']);
  for (const faux of ['', '#duel=miami', '#duel=miami.<b>', '#duel=miami.tokyo/<b>/', '#vol=miami.tokyo']) {
    assert.equal(lireDuel(faux), null);
  }
});
