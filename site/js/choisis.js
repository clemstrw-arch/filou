// Le vol et le quartier choisis dans chaque ville. La réglette et le duel partagent les mêmes choix.
import { memoire } from './page.js';

function relire(quoi) {
  try {
    return JSON.parse(memoire.lire(quoi)) ?? {};
  } catch {
    return {}; // mémoire abîmée
  }
}

// { miami: 'brickell' } et { miami: référence d'un vol }. Une ville sans choix prend toujours le moins cher.
export const choisis = { quartiers: relire('quartiers'), vols: relire('vols') };

const suiveurs = [];
export const suivreLesChoix = (reagir) => suiveurs.push(reagir);

export function retenir(quoi, ville, valeur) {
  choisis[quoi][ville] = valeur || undefined;
  memoire.ecrire(quoi, JSON.stringify(choisis[quoi]));
  for (const reagir of suiveurs) reagir();
}
