import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lire } from './fixtures/aide.mjs';
import { lireDeals, lireHotels, lireVols } from '../scan/serpapi.mjs';

test("lit la réponse d'exemple officielle de Google Flights", () => {
  const r = lireVols(lire('vols.json'), ['AUS']);
  assert.ok(r.prix > 0 && r.compagnie && r.de.length === 3 && r.vers.length === 3);
  assert.ok(r.lien.startsWith('https://www.google.com/'));
  assert.equal(r.habituel.length, 2);
  assert.deepEqual(lireVols({ vide: true }, ['AUS']), { prix: null });
  assert.deepEqual(lireVols(lire('vols.json'), ['MIA']), { prix: null }, "une autre ville n'est pas confondue");
});

test("lit la réponse d'exemple officielle des deals", () => {
  const l = lireDeals(lire('deals.json'));
  assert.equal(l.length, 3); // la doc en montre trois
  assert.equal(l[0].ville, 'São Vicente');
  assert.equal(l[0].remise, 77);
  assert.ok(l[0].image && l[0].lien);
  assert.equal(
    lireDeals({
      deals: [
        {
          ...lire('deals.json').deals[0],
          flight_link: 'javascript:alert(1)',
          thumbnail: 'https://mechant.example/x.png',
        },
      ],
    })[0].lien,
    null,
  );
});

test('garde les détails des vols et écarte ceux qui sont plus chers et plus longs', () => {
  const v = (price, total_duration, n = 1) => ({
    price,
    total_duration,
    flights: Array.from({ length: n }, (_, i) => ({
      airline: 'A',
      duration: 60,
      departure_airport: { id: i ? 'BEG' : 'CDG', time: '2027-07-17 10:00' },
      arrival_airport: { id: i === n - 1 ? 'MIA' : 'BEG', time: '2027-07-17 20:00' },
    })),
  });
  const r = lireVols(
    { best_flights: [v(752, 590), v(700, 1400, 2)], other_flights: [v(600, 1615, 2), v(655, 950, 2), v(800, 580)] },
    ['MIA'],
  );
  assert.deepEqual(
    r.options.map((o) => o.prix),
    [600, 655, 752],
    '10 minutes de moins ne valent pas 48 € de plus',
  );
  assert.deepEqual(
    lireVols({ best_flights: [v(815, 860, 2), v(1152, 695)] }, ['MIA']).options.map((o) => o.prix),
    [815, 1152],
    'le direct reste toujours',
  );
  assert.equal(r.prix, 600);
  assert.equal(r.direct.prix, 752);
  const o = lireVols(lire('vols.json'), ['AUS']).options[0];
  assert.equal(o.vols.length, o.escales + 1);
  assert.equal(o.correspondances.length, o.escales);
  assert.ok(o.co2.kg > 0 && o.vols[0].avion && o.vols[0].logo && o.arrivee.length === 16);
  assert.ok(o.vols.every((x) => x.services.every((e) => !/carbon|legroom/i.test(e))));
});

test('lit les conditions du billet et deux mois de prix', () => {
  const lireAvec = (extensions) => {
    const json = lire('vols.json');
    for (const v of [...(json.best_flights ?? []), ...(json.other_flights ?? [])]) v.extensions = extensions;
    const { valise, nonRemboursable } = lireVols(json, ['AUS']).options[0];
    return [valise, nonRemboursable];
  };
  const payante = ['Checked baggage for a fee', 'Fare non-refundable, taxes may be refundable'];
  assert.deepEqual(lireAvec(payante), ['payante', true]);
  assert.deepEqual(lireAvec(['1 free checked bag']), ['comprise', false]);
  assert.deepEqual(lireAvec(['Bag and fare conditions depend on the return flight']), [null, false], 'rien de deviné');
  assert.deepEqual(lireAvec(undefined), [null, false]);
  const { historique } = lireVols(lire('vols.json'), ['AUS']);
  assert.ok(historique.length > 3);
  assert.ok(historique.every((h) => /^\d{4}-\d\d-\d\d$/.test(h.jour) && h.prix > 0));
});

test('lit les hôtels et garde le prix du milieu, pour ne pas suivre un hôtel anormalement bon marché', () => {
  const hotel = (nom, total, plus) => ({
    type: 'hotel',
    name: nom,
    overall_rating: 4.2,
    total_rate: { extracted_lowest: total },
    ...plus,
  });
  const properties = [
    hotel('Cher', 3000),
    hotel('Louche', 100),
    hotel('B', 1200),
    hotel('C', 1300),
    hotel('D', null, { rate_per_night: { extracted_lowest: 140 } }),
    hotel('Mal noté', 500, { overall_rating: 3.1 }),
    hotel('Sans prix', undefined),
    hotel('Appartement', 200, { type: 'vacation rental' }),
  ];
  assert.deepEqual(lireHotels({ properties }, 10), {
    nuit: 130,
    hotels: [
      { nom: 'B', note: 4.2, nuit: 120 },
      { nom: 'C', note: 4.2, nuit: 130 },
      { nom: 'D', note: 4.2, nuit: 140 },
    ],
  });
  assert.deepEqual(lireHotels({ properties: properties.slice(0, 3) }, 10), { nuit: null, hotels: [] });
  assert.deepEqual(lireHotels({ vide: true }, 10), { nuit: null, hotels: [] });
});
