import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config, faux, vol } from './fixtures/aide.mjs';
import { messageAlerte } from '../scan/alertes.mjs';
import { scanner } from '../scan/scanner.mjs';
import { lireRetours, lireVols } from '../scan/serpapi.mjs';
import { offres } from '../site/js/etat.js';
import { instantsRetour } from '../site/js/heures.js';
import { alerteRetour, retoursDe } from '../site/js/retour.js';

const etape = (de, depart, vers, arrivee, duree) => ({ de, depart, vers, arrivee, duree });
const nuitACopenhague = {
  prix: 1146,
  duree: 1740,
  vols: [
    etape('HND', '2027-07-29 11:05', 'CPH', '2027-07-29 17:30', 805),
    etape('CPH', '2027-07-30 07:00', 'CDG', '2027-07-30 09:05', 125),
  ],
  correspondances: [{ id: 'CPH', duree: 810, nuit: true }],
};
const plusRapide = { ...nuitACopenhague, prix: 1186, duree: 1000 };
const sas = (prix, choix) => ({ prix, duree: 905, retours: { prix: 1146, vu: '2027-01-10T05:00:00Z', choix } });

test('prévient quand le retour compris dans le prix est bien plus long que l’aller', () => {
  const texte = (v) => alerteRetour(v).replaceAll('\u00a0', ' ');
  const nuit = 'À ce prix, le retour dure 29 h 00, avec une nuit à Copenhague.';
  assert.equal(texte(sas(1146, [nuitACopenhague, plusRapide])), `${nuit} Pour 40 € de plus, il dure 16 h 40.`);
  assert.equal(texte(sas(1146, [nuitACopenhague])), nuit);
  assert.equal(texte(sas(1146, [plusRapide])), '', 'à peine plus long : rien à dire');
  assert.equal(texte({ prix: 600, duree: 590 }), '', 'retour inconnu : on ne devine pas');

  const alerte = { ville: 'Tokyo', prix: 1146, seuil: 1200, depart: '2027-07-16', retour: '2027-07-29', de: 'CDG' };
  const { embeds } = messageAlerte({
    suivies: [{ ...alerte, vers: 'HND', compagnie: 'SAS', options: [sas(1146, [nuitACopenhague])] }],
    ailleurs: [],
  });
  assert.match(embeds[0].description, /une nuit à Copenhague/, 'Discord prévient aussi');
});

test("si l'aller change de prix, l'écart entre les retours reste", () => {
  const prix = retoursDe(sas(1200, [nuitACopenhague, plusRapide])).map((r) => r.prix);
  assert.deepEqual(prix, [1200, 1240]);
  assert.deepEqual(retoursDe({ prix: 600 }), []);
});

test('le calendrier compte le retour le moins cher, pas le prix annoncé à l’aller', () => {
  const lufthansa = { ...sas(1113, [{ ...nuitACopenhague, prix: 1133 }]), compagnie: 'Lufthansa' };
  lufthansa.retours.prix = 1113;
  const ville = { paires: { a_b: { options: [lufthansa, { prix: 1120, compagnie: 'Finnair' }] } } };
  const trouves = offres('a_b', ville).map(({ compagnie, prix }) => [compagnie, prix]);
  assert.deepEqual(trouves, [
    ['Finnair', 1120],
    ['Lufthansa', 1133],
  ]);
});

test("les heures d'un retour sont exactes, en remontant depuis Paris", () => {
  const [un, deux] = instantsRetour(nuitACopenhague.vols, nuitACopenhague.correspondances);
  assert.equal(new Date(deux.arrivee).toISOString(), '2027-07-30T07:05:00.000Z');
  assert.equal(new Date(deux.depart).toISOString(), '2027-07-30T05:00:00.000Z');
  assert.equal(new Date(un.arrivee).toISOString(), '2027-07-29T15:30:00.000Z');
  assert.equal(new Date(un.depart).toISOString(), '2027-07-29T02:05:00.000Z', '11 h 05 à Tokyo');
  assert.deepEqual(instantsRetour([], []), []);
  assert.equal(instantsRetour(nuitACopenhague.vols, [{}])[0].depart, null, 'escale inconnue : on ne devine pas');
});

test('garde le retour le moins cher et ceux qui valent leur prix', () => {
  const google = (price, total_duration, vers = 'CDG') => ({
    price,
    total_duration,
    flights: [{ departure_airport: { id: 'HND' }, arrival_airport: { id: vers }, airline: 'SAS' }],
  });
  const json = {
    other_flights: [
      google(2000, 800),
      google(1186, 1000),
      google(1146, 1740),
      google(1150, 1735),
      google(900, 700, 'HND'),
    ],
  };
  const trouves = lireRetours(json, ['CDG', 'ORY']);
  assert.deepEqual(
    trouves.map((r) => r.prix),
    [1146, 1186],
  );
  assert.deepEqual(lireRetours({ vide: true }, ['CDG']), []);
  const aller = lireVols({ other_flights: [{ ...google(600, 590, 'MIA'), departure_token: 'abc' }] }, ['MIA']);
  assert.equal(aller.options[0].jeton, 'abc');
});

test('le scan cherche les retours des vols de la réglette, avec les recherches en trop', async () => {
  const c = {
    ...config,
    cleEnPlus: 'CLE_TOKYO',
    tour: [['miami', 'los-angeles']],
    destinations: config.destinations.map((v) =>
      v.id === 'tokyo' ? { ...v, cle: 'CLE_TOKYO', rechercheMaxParScan: 2 } : v,
    ),
  };
  let demandes;
  let prix = 700;
  const passer = async (quand, avant, reste = 250, plus = {}) => {
    demandes = [];
    const option = (id, p, duree, numero) => ({
      prix: p,
      duree,
      compagnie: id,
      escales: 0,
      vols: [{ numero }],
      jeton: `${id} ${p}`,
    });
    const api = {
      ...faux(700),
      compte: async () => ({ total_searches_left: reste, plan_renewal_date: '2027-02-01' }),
      chercherVilles: async (_, villes) =>
        Object.fromEntries(
          villes.map((v) => [
            v.id,
            vol(prix, { options: [option(v.id, prix, 900, 'AA 1'), option(v.id, prix + 900, 600, 'AA 2')] }),
          ]),
        ),
      chercherRetours: async (_, ville, paire, jeton, cle) => {
        demandes.push(`${jeton} ${cle}`);
        return [{ prix, duree: 800, vols: [], correspondances: [] }];
      },
      ...plus,
    };
    const env = { SERPAPI_KEY: 'moi', CLE_TOKYO: 'ami' };
    const { donnees = null, etat = {} } = avant ?? {};
    return scanner({ config: c, donnees, etat, env, now: new Date(quand), api, envoi: async () => true, log() {} });
  };
  const premier = (r) => {
    const { paires } = r.donnees.destinations.miami;
    return Object.values(paires)
      .flatMap((p) => p.options)
      .find((o) => o.retours);
  };

  const un = await passer('2027-01-10T05:23:00Z');
  assert.deepEqual(demandes, ['miami 700 ami', 'los-angeles 700 ami', 'tokyo 700 ami'], 'pas le vol trop cher');
  assert.deepEqual(un.erreurs, []);
  assert.equal(premier(un).retours.choix.length, 1);
  assert.doesNotMatch(JSON.stringify(un.donnees), /jeton/, 'le jeton ne sert qu’une fois');

  const deux = await passer('2027-01-14T05:23:00Z', un);
  assert.equal(premier(deux).retours.vu, '2027-01-10T05:23:00.000Z', 'le retour connu est gardé');
  assert.ok(!demandes.includes('miami 700 ami'), 'même prix : pas redemandé');

  prix = 690;
  const trois = await passer('2027-01-18T05:23:00Z', deux);
  assert.ok(demandes.includes('miami 690 ami'), 'nouveau prix : redemandé');

  await passer('2027-01-20T05:23:00Z', un, 40);
  assert.deepEqual(demandes, [], 'quota trop juste : les vols de Tokyo passent avant');

  const panne = await passer('2027-01-10T05:23:00Z', null, 250, {
    chercherRetours: async () => {
      demandes.push('x');
      throw new Error('panne');
    },
  });
  assert.equal(demandes.length, 3, "en panne : un essai par ville, puis on n'insiste pas");
  assert.equal(panne.erreurs.length, 3);
  assert.ok(trois.donnees && panne.donnees, 'les prix sont gardés quand même');
});

test('un retour trop long fait chercher aussi celui du vol suivant', async () => {
  const option = (prix, heures, numero) => ({
    prix,
    duree: heures * 60,
    compagnie: 'Test',
    escales: 0,
    vols: [{ numero }],
    jeton: numero,
  });
  const demandes = [];
  const api = {
    ...faux(700),
    chercherVilles: async (_, villes) =>
      Object.fromEntries(
        villes.map((v) => [
          v.id,
          vol(1146, { options: v.id === 'tokyo' ? [option(1146, 15.1, 'SK 1'), option(1504, 13.9, 'JL 1')] : [] }),
        ]),
      ),
    chercherRetours: async (_, ville, paire, jeton) => {
      demandes.push(jeton);
      return [
        { prix: jeton === 'SK 1' ? 1146 : 1504, duree: jeton === 'SK 1' ? 1740 : 870, vols: [], correspondances: [] },
      ];
    },
  };
  const c = {
    ...config,
    cleEnPlus: 'CLE_TOKYO',
    tour: [['miami', 'los-angeles']],
    destinations: config.destinations.map((v) =>
      v.id === 'tokyo' ? { ...v, cle: 'CLE_TOKYO', rechercheMaxParScan: 1 } : v,
    ),
  };
  const env = { SERPAPI_KEY: 'moi', CLE_TOKYO: 'ami' };
  const r = await scanner({
    config: c,
    donnees: null,
    etat: {},
    env,
    now: new Date('2027-01-10T05:23:00Z'),
    api,
    envoi: async () => true,
    log() {},
  });
  assert.deepEqual(demandes, ['SK 1', 'JL 1'], "à l'aller seul, le direct serait trop cher");
  const [paire] = Object.values(r.donnees.destinations.tokyo.paires);
  assert.deepEqual(
    paire.options.map((o) => o.retours.prix),
    [1146, 1504],
  );
});

test('Discord compte le vrai prix, même si le retour est trouvé pendant ce scan', async () => {
  const [miami, losAngeles] = config.destinations;
  const uneSeuleDate = { fenetre: { debut: '2027-07-17', fin: '2027-07-27' }, nuits: { min: 10, max: 10 } };
  const c = {
    ...config,
    ...uneSeuleDate,
    cleEnPlus: 'CLE',
    tour: [['los-angeles']],
    destinations: [{ ...miami, cle: 'CLE', rechercheMaxParScan: 1 }, losAngeles],
  };
  // Google annonce un vol à "annonce" €, mais son retour le moins cher le fait monter à "reel" €.
  const passer = async (annonce, reel) => {
    const messages = [];
    const option = { ...vol(annonce), compagnie: 'Test Air', vols: [{ numero: 'AA 1' }], jeton: 'x' };
    const historique = [{ jour: '2027-01-01', prix: annonce + 50 }];
    const api = {
      ...faux(annonce),
      chercherVilles: async () => ({
        miami: vol(annonce, { options: [{ ...option }], historique }),
        'los-angeles': { prix: null },
      }),
      chercherRetours: async () => [{ prix: reel, duree: 600, vols: [], correspondances: [] }],
    };
    const { erreurs, etat: suite } = await scanner({
      config: c,
      donnees: null,
      etat: {},
      env: { SERPAPI_KEY: 'moi', CLE: 'ami' },
      now: new Date('2027-01-10T16:23:00Z'),
      api,
      envoi: async (message) => messages.push(message),
      log() {},
    });
    assert.deepEqual(erreurs, []);
    return { messages, alertes: Object.values(suite.alertes).map(({ prix }) => prix) };
  };
  const { seuil } = miami;

  const trompeur = await passer(seuil - 10, seuil + 20);
  assert.deepEqual(trompeur.alertes, [], 'annoncé sous le seuil, mais trop cher en vrai');
  const [resume] = trompeur.messages;
  assert.match(resume.embeds[0].title, new RegExp(`Miami à ${seuil + 20} €`), 'le point de la semaine aussi');
  assert.match(
    resume.embeds[0].description,
    /50 € de moins que la semaine dernière/,
    'on compare des prix comparables',
  );

  const bon = await passer(seuil - 50, seuil - 30);
  assert.match(bon.messages[0].content, new RegExp(`Miami à ${seuil - 30} €`));
  assert.deepEqual(bon.alertes, [seuil - 30], 'le vrai prix est retenu');
});
