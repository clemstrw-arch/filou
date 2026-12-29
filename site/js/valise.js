// Valise en soute. Google dit seulement si elle est en supplément, jamais son prix sur ces vols.
import { euros } from './textes.js';

// Pages officielles des tarifs, et prix d'une valise de 23 kg par trajet quand plusieurs sources concordent.
// Relevé en décembre 2026 : ces prix changent selon la date d'achat, d'où le « environ ».
const COMPAGNIES = {
  'Aer Lingus': { trajet: 75, tarifs: 'https://www.aerlingus.com/localized/en/modals/baggage-information.html' },
  'Air France': {
    trajet: 70,
    tarifs: 'https://wwws.airfrance.fr/information/bagages/bagages-supplementaires-plus-grands-plus-lourds',
  },
  'Air Serbia': { tarifs: 'https://www.airserbia.com/en/information/baggage' },
  'Air Transat': { tarifs: 'https://www.airtransat.com/fr-FR/info-voyage/options-tarifaires' },
  'British Airways': {
    trajet: 70,
    tarifs: 'https://www.britishairways.com/content/en/us/information/baggage-essentials',
  },
  'French bee': { trajet: 70, tarifs: 'https://www.frenchbee.com/services-fares/our-services/checked-baggage' },
  'Scandinavian Airlines': { trajet: 70, tarifs: 'https://www.flysas.com/en/travel-info/baggage/extra-baggage' },
  'Tap Air Portugal': { tarifs: 'https://www.flytap.com/en-ie/baggage/hold-baggage' },
};

// Le prix aller-retour de la valise : 0 si elle est comprise, null si on ne le connaît pas.
export function prixValise(vol) {
  if (vol.valise === 'comprise') return 0;
  const { trajet } = COMPAGNIES[vol.vols[0].compagnie] ?? {};
  return trajet ? trajet * 2 : null;
}

// Ce qu'on peut dire de la valise pour ce vol : un texte et, si on l'a, la page des tarifs.
export function valise(vol) {
  if (vol.valise === 'comprise') return { texte: 'Comprise' };
  const { compagnie } = vol.vols[0];
  const { tarifs } = COMPAGNIES[compagnie] ?? {};
  const prix = prixValise(vol);
  let texte = vol.valise === 'payante' ? 'En supplément' : null;
  if (prix) texte = `Environ ${euros(prix)} en plus, aller-retour`;
  if (tarifs) return { texte: texte ?? 'À vérifier', lien: { nom: `Tarifs ${compagnie}`, url: tarifs } };
  return { texte };
}
