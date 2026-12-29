// La section « Le duel » : deux villes côte à côte, point par point.
import { avis, habituelDe } from './avis.js';
import { datesIdeales, etat, toutesLesOffres } from './etat.js';
import { parOu } from './lieux.js';
import { adresseDuel, champion, comparer, lireDuel, resultat } from './match.js';
import { adresseVol } from './offre.js';
import { $, $$, memoire } from './page.js';
import { adressePage, envoyer } from './partage.js';
import { creditPhoto, photoDe } from './photo.js';
import { dates, duree, echapper, euros } from './textes.js';

let villes = []; // les identifiants des deux villes
let vols = []; // le vol qui représente chacune

const infos = (id) => etat.donnees.destinations[id];
const noms = () => villes.map((id) => infos(id).nom);
const avecValise = () => $('#avec-valise').checked;

const choisirVol = (id) =>
  champion(toutesLesOffres(infos(id)), {
    avecValise: avecValise(),
    ideal: datesIdeales(infos(id)),
    habituel: (vol) => habituelDe(vol, infos(id)),
  });

// ---------- Ce qu'on compare ----------
function noteValise({ soute }) {
  if (!avecValise()) return 'sans valise en soute';
  if (soute === null) return 'sans la valise, prix inconnu';
  return soute ? `dont environ ${euros(soute)} de valise` : 'valise comprise';
}

function texteHabituel(ecart) {
  if (ecart === null) return 'Inconnu';
  if (ecart === 0) return 'Pareil';
  return `${ecart < 0 ? '−' : '+'}${Math.abs(ecart)}\u00a0%`;
}

// Pour chaque ligne : son nom, le point en jeu s'il y en a un, la valeur et sa précision.
const LIGNES = [
  ['Prix aller-retour', 'prix', (vol) => euros(vol.total), noteValise],
  ['Trajet aller', 'trajet', (vol) => duree(vol.duree), parOu],
  [
    "Comparé à d'habitude",
    'affaire',
    (vol) => texteHabituel(vol.ecartHabituel),
    ({ habituel }) => habituel && `${habituel[0]} à ${euros(habituel[1])} d'habitude, sans valise`,
  ],
  ['Sur place', null, (vol) => `${vol.nuits} nuits`, (vol) => dates(vol.cle)],
  ["L'avis de Filou", null, (vol, id) => avis(vol, infos(id)).titre, () => ''],
];

// ---------- L'affichage ----------
export function montrerDuel() {
  vols = villes.map(choisirVol);
  const { gagnants, score, vainqueur } = comparer(...vols);
  $$('#duel .coin').forEach((coin, cote) => montrerCoin(coin, villes[cote], vainqueur, cote));
  $('#score').innerHTML = `${score[0]}<i>à</i>${score[1]}`;
  $('#points').innerHTML = LIGNES.map(([nom, point, valeur, note]) => {
    const cellule = (vol, cote) => `<p class="${point && gagnants[point] === cote ? 'gagne' : ''}">
        <span class="lu">${echapper(noms()[cote])} : </span><b>${echapper(valeur(vol, villes[cote]))}</b>
        <small>${echapper(note(vol))}</small></p>`;
    return `<li><h3>${nom}</h3>${vols.map(cellule).join('')}</li>`;
  }).join('');
  const { titre, raison } = resultat(vols, noms());
  $('#resultat').innerHTML = `<strong>${echapper(titre)}</strong> ${echapper(raison)}`;
  $('#voir-duel').innerHTML = villes
    .map((id, cote) => {
      const { cle, vols: etapes } = vols[cote];
      return `<a class="bouton clair" href="${echapper(adresseVol(id, cle, etapes))}">Voir ${echapper(infos(id).nom)}</a>`;
    })
    .join('');
  const photos = villes.map(photoDe).filter(Boolean);
  $('#credits-duel').innerHTML = photos.length ? `Photos : ${photos.map(creditPhoto).join('. ')}.` : '';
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

function partager(bouton) {
  const lignes = vols.map(
    (vol, cote) =>
      `${cote + 1}. ${noms()[cote]} : ${euros(vol.total)} (${noteValise(vol)}), ${duree(vol.duree)} de trajet, ` +
      dates(vol.cle),
  );
  const texte = [`${noms().join(' ou ')} ?`, lignes.join('\n'), 'Vote 1 ou 2.', 'Le duel complet :'].join('\n\n');
  envoyer(texte, adressePage(adresseDuel(villes, avecValise())), bouton);
}

// ---------- Mise en route ----------
const possibles = () => Object.keys(etat.donnees.destinations).filter((id) => toutesLesOffres(infos(id)).length);
const valides = (choix) =>
  choix?.length === 2 && choix[0] !== choix[1] && choix.every((id) => possibles().includes(id));

export function preparerDuel() {
  const choix = possibles();
  $('#duel').hidden = choix.length < 2;
  if (choix.length < 2) return;
  $('#avec-valise').checked = memoire.lire('valise') !== 'non';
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
  $('#avec-valise').addEventListener('change', () => {
    memoire.ecrire('valise', avecValise() ? 'oui' : 'non');
    montrerDuel();
  });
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
    $('#avec-valise').checked = recu.avecValise; // les mêmes prix que la personne qui l'envoie
    choisirVilles(recu.villes);
    $('#duel').scrollIntoView();
  }
  return true;
}
