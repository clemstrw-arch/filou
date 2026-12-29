import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adresseDuel, champion, comparer, lireDuel, resultat } from '../site/js/match.js';

const vol = (prix, heures, compagnie, plus) => ({
  prix,
  duree: heures * 60,
  cle: '2027-07-17_2027-07-29',
  valise: 'payante',
  vols: [{ compagnie }],
  ...plus,
});
const choisir = (vols, plus) =>
  champion(vols, { avecValise: true, ideal: '2027-07-17_2027-07-27', habituel: () => [700, 900], ...plus });

test('le duel choisit le meilleur compromis entre prix et temps, valise comprise', () => {
  const lent = vol(600, 27, 'French bee');
  const direct = vol(752, 10, 'French bee');
  const avec = choisir([lent, direct]);
  assert.equal(avec.prix, 752, '152 € pour 17 h de moins');
  assert.equal(avec.total, 892);
  assert.equal(avec.nuits, 12);
  assert.equal(avec.ecartHabituel, -6);
  assert.equal(choisir([lent, direct], { avecValise: false }).total, 752);
  const comprise = vol(860, 10, 'Air Transat', { valise: 'comprise' });
  assert.equal(choisir([direct, comprise]).prix, 860, 'plus cher, mais la valise est déjà dedans');
});

test("le duel évite les vols dont la valise a un prix inconnu, sauf s'il n'y a que ça", () => {
  const inconnu = vol(655, 10, 'Air Serbia');
  assert.equal(choisir([inconnu, vol(752, 10, 'French bee')]).prix, 752);
  const seul = choisir([inconnu]);
  assert.deepEqual([seul.total, seul.soute], [655, null]);
  assert.equal(choisir([inconnu, vol(752, 10, 'French bee')], { avecValise: false }).prix, 655);
  assert.equal(choisir([]), null);
  assert.equal(choisir([inconnu], { habituel: () => null }).ecartHabituel, null);
});

test('à prix égal, le duel garde les dates les plus proches des dates idéales', () => {
  const dates = ['2027-07-15_2027-07-25', '2027-07-16_2027-07-27'].map((cle) => vol(808, 14, 'Aer Lingus', { cle }));
  assert.equal(choisir(dates).cle, '2027-07-16_2027-07-27');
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
  const retour = (heures) => ({
    retours: { prix: 752, choix: [{ prix: 752, duree: heures * 60, vols: [], correspondances: [] }] },
  });
  const connu = vol(752, 10, 'French bee', retour(9));
  assert.equal(choisir([connu]).trajet, 600);
  assert.equal(choisir([connu], { sens: 'retour' }).trajet, 540);
  const inconnu = choisir([vol(752, 10, 'French bee')], { sens: 'retour' });
  assert.equal(inconnu.trajet, null);
  const vols = [choisir([connu], { sens: 'retour' }), inconnu];
  assert.equal(comparer(...vols).gagnants.trajet, null, 'retour inconnu : pas de point');
  assert.match(
    resultat([fiche(900, 540, 0, 'retour'), fiche(1300, 960, 0, 'retour')], noms).raison,
    /7\u00a0h\u00a000 de moins au retour/,
  );
});

test('le duel signale un vol mis de côté seulement si la valise décide', () => {
  const connu = vol(1186, 15, 'Scandinavian Airlines');
  const moinsCher = vol(1089, 15.6, 'Lufthansa');
  assert.equal(choisir([connu, moinsCher]).prix, 1186);
  assert.equal(choisir([connu, moinsCher]).ecarte.prix, 1089);
  assert.equal(choisir([connu, vol(1089, 40, 'Lufthansa')]).ecarte, null, 'trop long, il aurait perdu de toute façon');
  assert.equal(choisir([moinsCher]).ecarte, null, "il n'est pas mis de côté : c'est le seul");
  const sans = choisir([connu, moinsCher], { avecValise: false });
  assert.deepEqual([sans.prix, sans.ecarte], [1089, null]);
});

test("l'hôtel compte les vraies nuits sur place : un vol pour Tokyo arrive le lendemain", () => {
  const cle = '2027-07-16_2027-07-31';
  const tokyo = vol(1186, 15, 'Scandinavian Airlines', { cle, arrivee: '2027-07-17 07:55' });
  const avec = choisir([tokyo], { nuitee: 50 });
  assert.deepEqual([avec.nuits, avec.logement, avec.total], [14, 700, 1186 + 140 + 700]);
  const memeJour = vol(752, 10, 'French bee', { cle, arrivee: '2027-07-16 20:50' });
  assert.equal(choisir([memeJour], { nuitee: 50 }).nuits, 15);
  const sans = choisir([tokyo]);
  assert.deepEqual([sans.nuits, sans.logement, sans.total], [14, null, 1326]);
});

test('le duel accepte une égalité et un prix habituel inconnu', () => {
  assert.deepEqual(resultat([fiche(800, 900, null), fiche(900, 600, -5)], noms), {
    titre: 'Égalité',
    raison: "Miami\u00a0: 100\u00a0€ de moins. Tokyo\u00a0: 5\u00a0h\u00a000 de moins à l'aller.",
  });
  assert.equal(resultat([fiche(800, 600, 0), fiche(800, 600, 0)], noms).raison, 'Rien ne les sépare.');
});

test("le lien d'un duel rouvre les deux mêmes villes", () => {
  const villes = ['miami', 'los-angeles'];
  for (const valise of [true, false]) {
    for (const logement of ['hotel', 'airbnb', 'aucun']) {
      for (const quartiers of [
        ['south-beach', 'shinjuku'],
        [undefined, 'shinjuku'],
        [undefined, undefined],
      ]) {
        for (const sens of ['aller', 'retour']) {
          const choix = { valise, logement, quartiers, sens };
          assert.deepEqual(lireDuel(adresseDuel(villes, choix)), { villes, ...choix });
        }
      }
    }
  }
  for (const faux of ['', '#duel=miami', '#duel=miami.<b>', '#vol=miami.tokyo']) assert.equal(lireDuel(faux), null);
});
