// L'avis de Filou sur un vol affiché : acheter maintenant ou attendre.
import { datesDe, jourAParis } from './dates.js';
import { destination } from './etat.js';
import { prixHabituel, verdict } from './verdict.js';

export const habituelDe = (vol, ville = destination()) => prixHabituel(ville.paires, vol.cle);

export function avis(vol, ville = destination()) {
  return verdict({
    prix: vol.prix,
    depart: datesDe(vol.cle)[0],
    seuil: ville.seuil,
    habituel: habituelDe(vol, ville),
    valise: vol.valise,
    jour: jourAParis(Date.now()),
  });
}
