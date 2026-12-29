// Envoie une fausse alerte, signalée comme telle, pour vérifier le salon Discord.
import { envoyer, messageAlerte } from './alertes.mjs';

const essai = {
  ville: 'Test, Miami',
  prix: 499,
  depart: '2027-07-17',
  retour: '2027-07-27',
  de: 'CDG',
  vers: 'MIA',
  compagnie: 'Compagnie exemple',
  escales: 0,
  lien: 'https://www.google.com/travel/flights',
  page: null,
};

try {
  const envoye = await envoyer(messageAlerte({ suivies: [essai], ailleurs: [] }), process.env.DISCORD_WEBHOOK);
  console.log(envoye ? 'Alerte de test envoyée sur Discord.' : '::warning::DISCORD_WEBHOOK manque. Voir le README.');
} catch (e) {
  console.log(`::error::${e.message}`);
  process.exitCode = 1;
}
