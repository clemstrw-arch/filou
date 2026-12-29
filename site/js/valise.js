// Valise en soute. Google dit seulement si elle est comprise ou en supplément, jamais son prix.
const TARIFS = {
  'Aer Lingus': 'https://www.aerlingus.com/localized/en/modals/baggage-information.html',
  'Air France': 'https://wwws.airfrance.fr/information/bagages/bagages-supplementaires-plus-grands-plus-lourds',
  'Air Serbia': 'https://www.airserbia.com/en/information/baggage',
  'Air Transat': 'https://www.airtransat.com/fr-FR/info-voyage/options-tarifaires',
  'British Airways': 'https://www.britishairways.com/content/en/us/information/baggage-essentials',
  'French bee': 'https://www.frenchbee.com/services-fares/our-services/checked-baggage',
  'Scandinavian Airlines': 'https://www.flysas.com/en/travel-info/baggage/extra-baggage',
  'Tap Air Portugal': 'https://www.flytap.com/en-ie/baggage/hold-baggage',
};

// Ce qu'on peut dire de la valise pour ce vol : un texte et, si on l'a, la page des tarifs de la compagnie.
export function valise(vol) {
  if (vol.valise === 'comprise') return { texte: 'Comprise' };
  const { compagnie } = vol.vols[0];
  const texte = vol.valise === 'payante' ? 'En supplément' : null;
  if (!TARIFS[compagnie]) return { texte };
  return { texte: texte ?? 'À vérifier', lien: { nom: `Tarifs ${compagnie}`, url: TARIFS[compagnie] } };
}
