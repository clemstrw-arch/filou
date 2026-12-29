import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config, deal, now, vol } from './fixtures/aide.mjs';
import { choisirAlertes, envoyer, messageDiscord } from '../scan/alertes.mjs';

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
  const d = messageDiscord(choix);
  assert.ok(d.embeds.length <= 10);
  assert.match(d.content, /Miami à 500 €/);
  assert.match(d.embeds[0].description, /sam\. 17 juil\. → mar\. 27 juil\./);
  const long = { ...choix.suivies[0], escales: 1, duree: 1400, direct: vol(787, { compagnie: 'Direct Air' }) };
  assert.match(
    messageDiscord({ suivies: [long], ailleurs: [] }).embeds[0].description,
    /1 escale · 23\u00a0h\u00a020\. En direct : 787 €, Direct Air/,
  );
  assert.equal(await envoyer(choix, undefined), false);
  await assert.rejects(envoyer(choix, 'http://127.0.0.1:1/secret'), (e) => !e.message.includes('secret'));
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
  const d = messageDiscord({ suivies: Array(6).fill(v), ailleurs: Array(4).fill({ ...deal, lien }) });
  assert.ok(d.embeds[0].description.endsWith(`[Voir l'offre](${lien}) · [Voir sur Filou](${v.page})`));
  assert.ok(
    d.embeds.every((e) => e.url === lien),
    'le titre mène toujours à une offre',
  );
  assert.ok(d.embeds.reduce((n, e) => n + e.title.length + e.description.length, 0) < 6000);
});
