import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config, deal, now, vol } from './fixtures/aide.mjs';
import { choisirAlertes, envoyer, messageAlerte, messageResume } from '../scan/alertes.mjs';

test('alerte sous le seuil, sans répéter, sauf nouvelle baisse', () => {
  const v = { ...vol(549), id: 'miami_a', ville: 'Miami', seuil: 650, depart: '2027-07-17', retour: '2027-07-27' };
  const choix = (prix, deja) =>
    choisirAlertes({ suivies: [{ ...v, prix }], ailleurs: [] }, deja, config, now.getTime()).suivies.length;
  assert.equal(choix(650, {}), 0);
  assert.equal(choix(649, {}), 1);
  const hier = { miami_a: { prix: 549, quand: '2027-01-09T05:00:00Z' } };
  assert.equal(choix(545, hier), 0);
  assert.equal(choix(539, hier), 1);
  assert.equal(choix(549, { miami_a: { prix: 549, quand: '2027-01-01T05:00:00Z' } }), 1);
});

test('le message Discord est lisible et respecte ses limites', async () => {
  const choix = {
    suivies: [{ ...vol(500), ville: 'Miami', depart: '2027-07-17', retour: '2027-07-27' }],
    ailleurs: [deal],
  };
  const d = messageAlerte(choix);
  assert.ok(d.embeds.length <= 10);
  assert.match(d.content, /Miami à 500 €/);
  assert.match(d.embeds[0].description, /sam\. 17 juil\. → mar\. 27 juil\./);
  const long = { ...choix.suivies[0], escales: 1, duree: 1400, direct: vol(787, { compagnie: 'Direct Air' }) };
  assert.match(
    messageAlerte({ suivies: [long], ailleurs: [] }).embeds[0].description,
    /1 escale · 23\u00a0h\u00a020\. En direct : 787 €, Direct Air/,
  );
  assert.equal(await envoyer(d, undefined), false);
  await assert.rejects(envoyer(d, 'http://127.0.0.1:1/secret'), (e) => !e.message.includes('secret'));
});

test("Discord : les liens de l'offre et de Filou, sans jamais dépasser 6 000 caractères", () => {
  const lien = `https://www.google.com/${'x'.repeat(420)}`;
  const v = {
    ...vol(500),
    ville: 'Miami',
    depart: '2027-07-17',
    retour: '2027-07-27',
    lien,
    page: 'https://exemple.github.io/filou/#vol=miami.2027-07-17_2027-07-27.JU243',
  };
  const d = messageAlerte({ suivies: Array(6).fill(v), ailleurs: Array(4).fill({ ...deal, lien }) });
  assert.ok(d.embeds[0].description.endsWith(`[Voir l'offre](${lien}) · [Voir sur Filou](${v.page})`));
  assert.ok(
    d.embeds.every((e) => e.url === lien),
    'le titre mène toujours à une offre',
  );
  assert.ok(d.embeds.reduce((n, e) => n + e.title.length + e.description.length, 0) < 6000);
});

test('le point de la semaine donne un avis par ville et reste sous les limites de Discord', () => {
  const lien = `https://www.google.com/${'x'.repeat(420)}`;
  const page = 'https://exemple.github.io/filou/#vol=miami.2027-07-17_2027-07-27.JU243';
  const ville = { ...vol(600), depart: '2027-07-17', retour: '2027-07-27', lien, page };
  const attendre = { acheter: false, titre: 'Attends', raison: 'Dans les prix habituels.' };
  const villes = [
    { ...ville, ville: 'Miami', avant: 640, avis: { acheter: true, titre: 'Achète', raison: 'Sous ton seuil.' } },
    { ...ville, ville: 'Los Angeles', avant: 600, avis: attendre },
    { ...ville, ville: 'Tokyo', avis: attendre },
  ];
  const quotas = [
    { villes: ['Miami', 'Los Angeles'], reste: 150, renouvellement: '2027-01-28' },
    { villes: ['Tokyo'], reste: 230, renouvellement: '2027-01-30' },
  ];
  const ailleurs = ['Amman', 'Amman', 'Rome', 'Alghero', 'Nice'].map((nom) => ({ ...deal, ville: nom, lien }));
  const m = messageResume({ villes, ailleurs, quotas });
  assert.equal(m.embeds[0].title, 'Miami à 600 € : achète');
  assert.match(m.embeds[0].description, /^Sous ton seuil\.\n40 € de moins que la semaine dernière\./);
  assert.match(m.embeds[1].description, /Même prix que la semaine dernière/);
  assert.doesNotMatch(m.embeds[2].description, /semaine dernière/, 'prix inconnu il y a une semaine : on se tait');
  const plans = m.embeds[3].description.split('\n').map((ligne) => ligne.slice(1, ligne.indexOf(']')));
  assert.deepEqual(plans, ['Amman', 'Rome', 'Alghero'], 'chaque ville une seule fois');
  assert.equal(
    m.embeds[3].footer.text,
    "Recherches restantes : 150 pour Miami et Los Angeles jusqu'au 28 janvier, 230 pour Tokyo jusqu'au 30 janvier.",
  );
  const taille = (e) => e.title.length + e.description.length + (e.footer?.text.length ?? 0);
  assert.ok(m.embeds.reduce((n, e) => n + taille(e), 0) < 6000);
  const seul = [{ villes: ['Miami'], reste: 3, renouvellement: null }];
  const vide = messageResume({ villes: villes.slice(0, 1), ailleurs: [], quotas: seul });
  assert.equal(vide.embeds[0].footer.text, 'Recherches restantes : 3.');
});
