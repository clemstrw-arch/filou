// L'avis de Filou sur un vol affiché : acheter maintenant ou attendre.
import { datesDe, jourAParis } from './dates.js';
import { destination } from './etat.js';
import { prixHabituel, verdict } from './verdict.js';

export const habituelDe = (vol) => prixHabituel(destination().paires, vol.cle);

export function avis(vol) {
  return verdict({
    prix: vol.prix,
    depart: datesDe(vol.cle)[0],
    seuil: destination().seuil,
    habituel: habituelDe(vol),
    valise: vol.valise,
    jour: jourAParis(Date.now()),
  });
}
