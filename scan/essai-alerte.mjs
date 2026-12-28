// Envoie une fausse alerte, signalée comme telle, pour vérifier Discord et l'e-mail.
import { envoyer } from './alertes.mjs';

const r = await envoyer({
  miami: [{ ville: 'Ceci est un test, Miami', prix: 499, depart: '2027-07-17', retour: '2027-07-27', de: 'CDG', vers: 'MIA', compagnie: 'Compagnie exemple', escales: 0, lien: 'https://www.google.com/travel/flights' }],
  ailleurs: [],
}, process.env);
if (r.aucun) console.log('::warning::Ni Discord ni e-mail ne sont configurés. Voir le README, étapes 2 et 3.');
if (r.ok.length) console.log(`Test envoyé : ${r.ok.join(', ')}.`);
for (const e of r.rates) console.log(`::error::${e}`);
if (r.rates.length) process.exitCode = 1;
