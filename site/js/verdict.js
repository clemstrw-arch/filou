// "J'achète ou j'attends ?" Des règles simples, les mêmes sur le site et sur Discord.
import { ajouter, datesDe, ecart } from './dates.js';
import { dateSimple, euros } from './textes.js';

// D'après Google Flights (octobre 2026), un vol international est souvent au plus bas entre 133 et 50 jours
// avant le départ. C'est une moyenne calculée aux États-Unis, pas une promesse pour ce trajet.
const OUVRE = 133;
const FERME = 50;

// La fourchette de prix habituelle [bas, haut] donnée par Google pour ces dates, ou pour les dates connues
// les plus proches. null si aucune n'est connue.
export function prixHabituel(paires, cle) {
  const [depart] = datesDe(cle);
  const distance = (c) => Math.abs(ecart(depart, datesDe(c)[0]));
  const connues = Object.keys(paires).filter((c) => paires[c].habituel);
  const proche = paires[cle]?.habituel ? cle : connues.sort((a, b) => distance(a) - distance(b))[0];
  return paires[proche]?.habituel ?? null;
}

// "jour" est la date d'aujourd'hui.
export function verdict({ prix, depart, seuil, habituel, valise, jour }) {
  const reste = ecart(jour, depart);
  const [bas, haut] = habituel ?? [];
  const fin = dateSimple(ajouter(depart, -FERME));

  const rappel = valise === 'comprise' ? '' : ' Regarde quand même le prix de la valise.';
  const achete = (raison) => ({ acheter: true, titre: 'Achète', raison: raison + rappel });
  if (prix < seuil) return achete(`${euros(prix)}, c'est sous ton seuil de ${euros(seuil)}.`);
  if (prix < bas) return achete(`C'est ${euros(bas - prix)} de moins que le prix habituel.`);
  if (reste <= FERME) return achete(`Le départ est dans ${reste} jours : attendre coûte souvent plus cher.`);
  if (reste <= OUVRE && prix <= (bas + haut) / 2) {
    return achete(`Dans le bas des prix habituels, et la bonne période s'arrête vers le ${fin}.`);
  }

  let constat = '';
  if (habituel)
    constat = prix > haut ? `${euros(prix - haut)} au-dessus du prix habituel. ` : 'Dans les prix habituels. ';
  const periode =
    reste > OUVRE
      ? `C'est souvent moins cher entre le ${dateSimple(ajouter(depart, -OUVRE))} et le ${fin}.`
      : `Tu as jusqu'au ${fin} environ pour attraper mieux.`;
  return { acheter: false, titre: 'Attends', raison: constat + periode };
}
