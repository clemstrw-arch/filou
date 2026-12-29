// La section « Le duel » : deux villes côte à côte, point par point.
import { avis, habituelDe } from './avis.js';
import { datesIdeales, etat, toutesLesOffres } from './etat.js';
import { parOu } from './lieux.js';
import { adresseDuel, champion, comparer, lireDuel, resultat } from './match.js';
import { adresseVol } from './offre.js';
import { $, $$, memoire } from './page.js';
import { adressePage, envoyer } from './partage.js';
import { creditPhoto, photoDe } from './photo.js';
import { dates, depuis, duree, echapper, enumerer, euros } from './textes.js';

let villes = []; // les identifiants des deux villes
let vols = []; // le vol qui représente chacune

const infos = (id) => etat.donnees.destinations[id];
const noms = () => villes.map((id) => infos(id).nom);

// Ce qu'on ajoute au prix du vol. L'hôtel ne compte que si on connaît son prix dans les deux villes.
const OPTIONS = ['valise', 'hotel'];
const bouton = (option) => $(`#avec-${option}`);
const hotelsConnus = () => villes.every((id) => infos(id).logement?.nuit);
const compte = (option) => bouton(option).checked && (option !== 'hotel' || hotelsConnus());

const choisirVol = (id) =>
  champion(toutesLesOffres(infos(id)), {
    avecValise: compte('valise'),
    ideal: datesIdeales(infos(id)),
    habituel: (vol) => habituelDe(vol, infos(id)),
    nuitee: compte('hotel') ? infos(id).logement.nuit : null,
  });

// ---------- Ce qu'on compare ----------
// "vol 752 €, valise 140 € et hôtel 720 €"
function composition({ prix, soute, hotel }) {
  const parts = [`vol ${euros(prix)}`];
  if (soute) parts.push(`valise ${euros(soute)}`);
  if (hotel) parts.push(`hôtel ${euros(hotel)}`);
  if (!compte('valise')) return parts.length > 1 ? enumerer(parts) : 'vol seul';
  if (soute === null) return `${enumerer(parts)}, sans la valise (prix inconnu)`;
  return `${enumerer(parts)}${soute === 0 ? ', valise comprise' : ''}`;
}

const volEcarte = ({ prix, vols: [{ compagnie }], cle }, ville) =>
  `${ville} a aussi un vol à ${euros(prix)} avec ${compagnie}, du ${dates(cle)}. ` +
  'Il ne compte pas ici, car Filou ne connaît pas le prix de sa valise.';

function texteHabituel(ecart) {
  if (ecart === null) return 'Inconnu';
  if (ecart === 0) return 'Pareil';
  return `${ecart < 0 ? '−' : '+'}${Math.abs(ecart)}\u00a0%`;
}

// Pour chaque ligne : son nom, le point en jeu s'il y en a un, la valeur et sa précision.
const LIGNES = [
  { nom: 'Prix par personne', point: 'prix', valeur: (vol) => euros(vol.total), note: composition },
  { nom: 'Trajet aller', point: 'trajet', valeur: (vol) => duree(vol.duree), note: parOu },
  {
    nom: "Vol comparé à d'habitude",
    point: 'affaire',
    valeur: (vol) => texteHabituel(vol.ecartHabituel),
    note: ({ habituel }) => habituel && `${habituel[0]} à ${euros(habituel[1])} d'habitude, sans valise`,
  },
  { nom: 'Sur place', valeur: (vol) => `${vol.nuits} nuits`, note: (vol) => `voyage du ${dates(vol.cle)}` },
  {
    nom: "Une nuit d'hôtel",
    si: () => compte('hotel'),
    valeur: (vol, id) => euros(infos(id).logement.nuit),
    note: (vol, id) => `par personne, à ${infos(id).logement.parChambre} par chambre`,
  },
  { nom: "L'avis de Filou", valeur: (vol, id) => avis(vol, infos(id)).titre, note: () => '' },
];

// ---------- L'affichage ----------
export function montrerDuel() {
  bouton('hotel').parentElement.hidden = !hotelsConnus();
  vols = villes.map(choisirVol);
  const { gagnants, score, vainqueur } = comparer(...vols);
  $$('#duel .coin').forEach((coin, cote) => montrerCoin(coin, villes[cote], vainqueur, cote));
  $('#score').innerHTML = `${score[0]}<i>à</i>${score[1]}`;
  $('#points').innerHTML = LIGNES.filter(({ si }) => !si || si())
    .map(({ nom, point, valeur, note }) => {
      const cellule = (vol, cote) => `<p class="${point && gagnants[point] === cote ? 'gagne' : ''}">
        <span class="lu">${echapper(noms()[cote])} : </span><b>${echapper(valeur(vol, villes[cote]))}</b>
        <small>${echapper(note(vol, villes[cote]))}</small></p>`;
      return `<li><h3>${nom}</h3>${vols.map(cellule).join('')}</li>`;
    })
    .join('');
  const { titre, raison } = resultat(vols, noms());
  $('#resultat').innerHTML =
    `<strong>${echapper(titre)}</strong> ${echapper(raison)}` +
    vols
      .map(({ ecarte }, cote) => (ecarte ? `<small>${echapper(volEcarte(ecarte, noms()[cote]))}</small>` : ''))
      .join('');
  $('#voir-duel').innerHTML = villes
    .map((id, cote) => {
      const { cle, vols: etapes } = vols[cote];
      return `<a class="bouton clair" href="${echapper(adresseVol(id, cle, etapes))}">Voir ${echapper(infos(id).nom)}</a>`;
    })
    .join('');
  montrerHotels();
  $('#note-duel').textContent = [
    'Pour chaque ville, le meilleur compromis entre prix et temps de trajet.',
    compte('valise') && 'Le prix de la valise est approximatif.',
    compte('hotel') ? 'Les repas et les transports sur place ne sont pas comptés.' : "L'hôtel n'est pas compté.",
  ]
    .filter(Boolean)
    .join(' ');
  const photos = villes.map(photoDe).filter(Boolean);
  $('#credits-duel').innerHTML = photos.length ? `Photos : ${photos.map(creditPhoto).join('. ')}.` : '';
}

// D'où vient le prix d'une nuit : trois hôtels autour du prix retenu dans chaque ville.
function montrerHotels() {
  const boite = $('#hotels');
  boite.hidden = !compte('hotel');
  if (boite.hidden) return;
  const listes = villes.map((id) => {
    const { nom, logement } = infos(id);
    const recherche = new URLSearchParams({ q: `Hôtels à ${nom}`, hl: 'fr', gl: 'fr', curr: 'EUR' });
    const hotels = logement.hotels.map(
      (h) =>
        `<li>${echapper(h.nom)}<small>${euros(h.nuit)} la nuit, noté ${String(h.note).replace('.', ',')}/5</small></li>`,
    );
    return `<div><h4>${echapper(nom)}</h4><ul>${hotels.join('')}</ul>
      <a href="https://www.google.com/travel/search?${echapper(recherche)}" target="_blank" rel="noopener noreferrer">Voir sur Google Hotels</a></div>`;
  });
  boite.querySelector('div').innerHTML = listes.join('');
  boite.querySelector('p').textContent =
    'Filou prend le prix du milieu parmi les moins chers des hôtels 3 et 4 étoiles notés 4/5 ou plus, taxes comprises. ' +
    `Prix par personne, vérifiés ${depuis(infos(villes[0]).logement.vu)}.`;
}

function montrerCoin(coin, id, vainqueur, cote) {
  coin.classList.toggle('perdant', vainqueur === 1 - cote);
  coin.querySelector('.nom').textContent = infos(id).nom;
  coin.querySelector('select').value = id;
  const image = coin.querySelector('img');
  const photo = photoDe(id);
  image.hidden = !photo;
  if (!photo || image.dataset.v === id) return;
  image.dataset.v = id;
  image.style.objectPosition = photo.cadre;
  image.src = photo.petite;
}

function choisirVilles(nouvelles) {
  villes = nouvelles;
  memoire.ecrire('duel', villes.join('.'));
  montrerDuel();
}

function partager(clique) {
  const lignes = vols.map(
    (vol, cote) =>
      `${cote + 1}. ${noms()[cote]} : ${euros(vol.total)} par personne (${composition(vol)}), ` +
      `${duree(vol.duree)} de trajet, du ${dates(vol.cle)}`,
  );
  const texte = [`${noms().join(' ou ')} ?`, lignes.join('\n'), 'Vote 1 ou 2.', 'Le duel complet :'].join('\n\n');
  const choix = Object.fromEntries(OPTIONS.map((option) => [option, bouton(option).checked]));
  envoyer(texte, adressePage(adresseDuel(villes, choix)), clique);
}

// ---------- Mise en route ----------
const possibles = () => Object.keys(etat.donnees.destinations).filter((id) => toutesLesOffres(infos(id)).length);
const valides = (choix) =>
  choix?.length === 2 && choix[0] !== choix[1] && choix.every((id) => possibles().includes(id));

export function preparerDuel() {
  const choix = possibles();
  $('#duel').hidden = choix.length < 2;
  if (choix.length < 2) return;
  const options = choix.map((id) => `<option value="${echapper(id)}">${echapper(infos(id).nom)}</option>`).join('');
  $$('#duel select').forEach((liste, cote) => {
    liste.innerHTML = options;
    liste.addEventListener('change', () => {
      const nouvelles = [...villes];
      if (liste.value === villes[1 - cote]) nouvelles.reverse(); // la même ville des deux côtés : on échange
      nouvelles[cote] = liste.value;
      choisirVilles(nouvelles);
    });
  });
  for (const option of OPTIONS) {
    bouton(option).checked = memoire.lire(option) !== 'non';
    bouton(option).addEventListener('change', () => {
      memoire.ecrire(option, bouton(option).checked ? 'oui' : 'non');
      montrerDuel();
    });
  }
  $('#envoyer-duel').addEventListener('click', (e) => partager(e.currentTarget));
  const derniers = memoire.lire('duel')?.split('.');
  choisirVilles(valides(derniers) ? derniers : choix.slice(0, 2));
}

// Quelqu'un a reçu le lien d'un duel. Renvoie vrai si l'adresse en contenait un.
export function ouvrirDuelPartage() {
  const recu = lireDuel(location.hash);
  if (!recu) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (valides(recu.villes)) {
    for (const option of OPTIONS) bouton(option).checked = recu[option]; // les mêmes prix que la personne qui l'envoie
    choisirVilles(recu.villes);
    $('#duel').scrollIntoView();
  }
  return true;
}
