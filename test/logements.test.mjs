import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chercherAirbnb, lireAirbnb, lireHotels } from '../scan/logements.mjs';
import { quartierRetenu, quartiersConnus } from '../site/js/logement.js';

const quartier = { nom: 'South Beach', centre: [25.7826, -80.1341] };
const ici = { latitude: 25.785, longitude: -80.135 };
const loin = { latitude: 25.7602, longitude: -80.1959 }; // Brickell, à 6 km
const voyage = { quartier, nuits: 10, personnes: 2 };

const hotel = (nom, total, plus) => ({
  type: 'hotel',
  name: nom,
  overall_rating: 4.2,
  total_rate: { extracted_lowest: total },
  gps_coordinates: ici,
  ...plus,
});
const prix = [900, 1000, 1200, 1400, 1600, 1800, 2000, 2200];

test("le prix d'une nuit à l'hôtel est bas mais pas le plus bas, par personne et dans le quartier", () => {
  const properties = [
    ...prix.map((p) => hotel(`Hôtel ${p}`, p)),
    hotel('Trop loin', 300, { gps_coordinates: loin }),
    hotel('Lieu inconnu', 300, { gps_coordinates: undefined }),
    hotel('Mal noté', 300, { overall_rating: 3.1 }),
    hotel('Sans prix', undefined),
    hotel('Appartement', 300, { type: 'vacation rental' }),
  ];
  const { nuit, nombre, exemples } = lireHotels({ properties }, voyage);
  assert.equal(nuit, 60, '1200 € pour 10 nuits à deux, avec deux hôtels sur huit moins chers');
  assert.equal(nombre, 8);
  assert.deepEqual(
    exemples.map((e) => [e.nom, e.note, e.nuit]),
    [
      ['Hôtel 1000', 4.2, 50],
      ['Hôtel 1200', 4.2, 60],
      ['Hôtel 1400', 4.2, 70],
    ],
  );
  assert.ok(exemples.every((e) => e.lien.startsWith('https://www.google.com/travel/search?q=H')));
  const serre = { ...voyage, quartier: { ...quartier, rayon: 0.2 } };
  assert.equal(lireHotels({ properties }, serre).nombre, 0, 'un quartier peut avoir son propre rayon');
});

test("sans prix du séjour, le prix d'une nuit suffit", () => {
  const properties = prix.map((p) => hotel('H', null, { rate_per_night: { extracted_lowest: p / 10 } }));
  assert.equal(lireHotels({ properties }, voyage).nuit, 60);
});

test('lit les Airbnb : prix du séjour entier, seulement les bien notés, seulement les liens Airbnb', () => {
  const airbnb = (p, plus) => ({
    name: `Studio ${p}`,
    rating: 4.9,
    extracted_price: p,
    link: 'https://www.airbnb.fr/rooms/1',
    gps_coordinates: ici,
    ...plus,
  });
  const organic_results = [
    ...prix.map((p) => airbnb(p)),
    airbnb(100, { rating: 4.2 }),
    airbnb(100, { rating: undefined }),
    airbnb(100, { gps_coordinates: loin }),
  ];
  organic_results[2].link = 'javascript:alert(1)';
  const { nuit, nombre, exemples } = lireAirbnb({ organic_results }, voyage);
  assert.deepEqual([nuit, nombre], [60, 8]);
  assert.deepEqual(
    exemples.map((e) => e.lien),
    ['https://www.airbnb.fr/rooms/1', null, 'https://www.airbnb.fr/rooms/1'],
  );
});

test("trop peu de réponses : aucun prix plutôt qu'un prix douteux", () => {
  const vide = { nuit: null, nombre: 0, exemples: [] };
  assert.deepEqual(lireHotels({ vide: true }, voyage), vide);
  assert.deepEqual(lireAirbnb({ vide: true }, voyage), vide);
  const quatre = prix.slice(0, 4).map((p) => hotel('H', p));
  assert.deepEqual(lireHotels({ properties: quatre }, voyage), { ...vide, nombre: 4 });
});

test('sans choix, le site prend le quartier le moins cher, et ignore ceux sans prix', () => {
  const ville = {
    quartiers: [
      { id: 'a', hotel: { nuit: 80 }, airbnb: { nuit: null } },
      { id: 'b', hotel: { nuit: 60 } },
      { id: 'c' },
    ],
  };
  assert.equal(quartierRetenu(ville, 'hotel').id, 'b');
  assert.equal(quartierRetenu(ville, 'hotel', 'a').id, 'a');
  assert.equal(quartierRetenu(ville, 'hotel', 'c').id, 'b', "le quartier choisi n'a pas de prix");
  assert.equal(quartierRetenu(ville, 'airbnb'), null);
  assert.deepEqual(quartiersConnus({}, 'hotel'), [], "données d'avant les quartiers");
});

test("Airbnb est cherché dans un carré autour du quartier, sans jamais montrer la clé en cas d'erreur", async (t) => {
  let demande;
  t.mock.method(globalThis, 'fetch', async (url) => {
    demande = new URL(url).searchParams;
    return Response.json({ error: 'refusé pour secret' }, { status: 500 });
  });
  const sejour = { depart: '2027-07-17', retour: '2027-07-27' };
  await assert.rejects(chercherAirbnb({ quartier, sejour, personnes: 2 }, 'secret'), /refusé pour \*\*\*/);
  const [nord, est, sud, ouest] = demande.get('map_bounds').split(',').map(Number);
  assert.ok(nord > ici.latitude && sud < quartier.centre[0] && est > ici.longitude && ouest < quartier.centre[1]);
  assert.ok(Math.abs((nord - sud) * 111.2 - 4) < 0.01, '4 km de haut');
  assert.equal(demande.get('q'), null);
});
