// La section « Le duel » : deux villes côte à côte, point par point.
import { habituelDe } from './avis.js';
import { boutonsSens, ecouterDetail } from './detail.js';
import { datesIdeales, etat, toutesLesOffres } from './etat.js';
import { parOu } from './lieux.js';
import { exemples, listeQuartiers, methode, quartierRetenu, quartiersConnus, TYPES } from './logement.js';
import { adresseDuel, champion, comparer, lireDuel, resultat } from './match.js';
import { adresseVol } from './offre.js';
import { $, $$, garderFocus, memoire, segment } from './page.js';
import { adressePage, envoyer } from './partage.js';
import { creditPhoto, photoDe } from './photo.js';
import { retourChoisi, texteDuree, texteTrajets, trajetDe } from './retour.js';
import { dates, echapper, enumerer, euros } from './textes.js';

let villes = []; // les identifiants des deux villes
let vols = []; // le vol qui représente chacune
let sens = 'aller'; // le trajet comparé, à l'aller ou au retour

const infos = (id) => etat.donnees.destinations[id];
const noms = () => villes.map((id) => infos(id).nom);

// Ce qu'on ajoute au prix du vol. Un logement ne compte que si on connaît son prix dans les deux villes.
let logement = 'aucun'; // ou un des TYPES
let choisis = {}; // le quartier choisi dans chaque ville : { miami: 'brickell' }
const avecValise = () => $('#avec-valise').checked;
const connu = (type) => type in TYPES && villes.every((id) => quartiersConnus(infos(id), type).length);
const compte = () => (connu(logement) ? logement : null);
const quartier = (id) => compte() && quartierRetenu(infos(id), logement, choisis[id]);

const choisirVol = (id) =>
  champion(toutesLesOffres(infos(id)), {
    avecValise: avecValise(),
    ideal: datesIdeales(infos(id)),
    habituel: (vol) => habituelDe(vol, infos(id)),
    nuitee: quartier(id)?.[logement].nuit ?? null,
    sens,
  });

// ---------- Ce qu'on compare ----------
// "vol 752 €, valise 140 € et hôtel 720 €"
function composition(vol) {
  const parts = [`vol ${euros(vol.prix)}`];
  if (vol.soute) parts.push(`valise ${euros(vol.soute)}`);
  if (vol.logement) parts.push(`${TYPES[logement].nom} ${euros(vol.logement)}`);
  if (!avecValise()) return parts.length > 1 ? enumerer(parts) : 'vol seul';
  if (vol.soute === null) return `${enumerer(parts)}, sans la valise (prix inconnu)`;
  return `${enumerer(parts)}${vol.soute === 0 ? ', valise comprise' : ''}`;
}

const volEcarte = ({ prix, vols: [{ compagnie }], cle }, ville) =>
  `${ville} a aussi un vol à ${euros(prix)} avec ${compagnie}, du ${dates(cle)}. ` +
  'Il ne compte pas ici, car Filou ne connaît pas le prix de sa valise.';

function texteHabituel(ecart) {
  if (ecart === null) return 'Inconnu';
  if (ecart === 0) return 'Pareil';
  return `${ecart < 0 ? '−' : '+'}${Math.abs(ecart)}\u00a0%`;
}

// "62 € la nuit, en partageant à 2, du 15 au 27 juillet"
function surPlace(vol, id) {
  const nuit =
    compte() && `${euros(quartier(id)[logement].nuit)} la nuit, en partageant à ${etat.donnees.reglages.parLogement}`;
  return [nuit, `du ${dates(vol.cle)}`].filter(Boolean).join(', ');
}

// Pour chaque ligne : son nom, le point en jeu s'il y en a un, la valeur et sa précision.
// "choix" se règle pour les deux villes, "avant" pour une seule.
const LIGNES = [
  { nom: 'Prix par personne', point: 'prix', valeur: (vol) => euros(vol.total), note: composition },
  {
    nom: 'Trajet',
    point: 'trajet',
    choix: () => boutonsSens(sens),
    valeur: (vol) => texteDuree(vol, sens),
    note: (vol) => (trajetDe(vol, sens) ? parOu(trajetDe(vol, sens)) : 'retour pas encore cherché'),
  },
  {
    nom: "Vol comparé à d'habitude",
    point: 'affaire',
    valeur: (vol) => texteHabituel(vol.ecartHabituel),
    note: ({ habituel }) => habituel && `${habituel[0]} à ${euros(habituel[1])} d'habitude, sans valise`,
  },
  {
    nom: 'Sur place',
    avant: (id) => compte() && listeQuartiers(infos(id), logement, quartier(id)),
    valeur: (vol) => `${vol.nuits} nuits`,
    note: surPlace,
  },
];

// ---------- L'affichage ----------
function montrerDuel() {
  $('#logement').hidden = !Object.keys(TYPES).some(connu);
  vols = villes.map(choisirVol);
  const { gagnants, score } = comparer(...vols);
  $$('#duel .coin').forEach((coin, cote) => montrerCoin(coin, villes[cote]));
  $('#score').innerHTML = `${score[0]}<i>à</i>${score[1]}`;
  const ligne = ({ nom, point, choix, avant, valeur, note }) => {
    const cellule = (vol, cote) => `<p class="${point && gagnants[point] === cote ? 'gagne' : ''}">
      ${avant?.(villes[cote]) || ''}<span class="lu">${echapper(noms()[cote])} : </span><b>${echapper(valeur(vol, villes[cote]))}</b>
      <small>${echapper(note(vol, villes[cote]))}</small></p>`;
    return `<li><h3>${nom}</h3>${choix?.() ?? ''}${vols.map(cellule).join('')}</li>`;
  };
  garderFocus($('#points'), () => ($('#points').innerHTML = LIGNES.map(ligne).join('')));
  const { titre, raison } = resultat(vols, noms());
  $('#resultat').innerHTML =
    `<strong>${echapper(titre)}</strong> ${echapper(raison)}` +
    vols
      .map(({ ecarte }, cote) => (ecarte ? `<small>${echapper(volEcarte(ecarte, noms()[cote]))}</small>` : ''))
      .join('');
  $('#voir-duel').innerHTML = villes
    .map((id, cote) => {
      const vol = vols[cote];
      const adresse = adresseVol(id, vol.cle, vol.vols, retourChoisi(vol)?.vols);
      return `<a class="bouton clair" href="${echapper(adresse)}">Voir ${echapper(infos(id).nom)}</a>`;
    })
    .join('');
  montrerExemples();
  $('#note-duel').textContent = [
    'Pour chaque ville, le meilleur compromis entre le prix et le temps de trajet, aller et retour.',
    avecValise() && 'Le prix de la valise est approximatif.',
    noteLogement(),
  ]
    .filter(Boolean)
    .join(' ');
  const photos = villes.map(photoDe).filter(Boolean);
  $('#credits-duel').innerHTML = photos.length ? `Photos : ${photos.map(creditPhoto).join('. ')}.` : '';
}

function noteLogement() {
  if (compte()) return 'Les repas et les transports sur place ne sont pas comptés.';
  if (logement === 'aucun') return "Le logement n'est pas compté.";
  return `Le prix d'un ${TYPES[logement].nom} n'est pas encore connu dans les deux villes\u00a0: il n'est pas compté.`;
}

function montrerExemples() {
  const boite = $('#logements');
  boite.hidden = !compte();
  if (boite.hidden) return;
  const quartiers = villes.map(quartier);
  $('summary', boite).textContent = TYPES[logement].titre;
  $('.exemples', boite).innerHTML = quartiers.map((q) => exemples(q, logement)).join('');
  $('.note', boite).textContent = methode(logement, quartiers[0][logement].vu);
}

function montrerCoin(coin, id) {
  $('.nom', coin).textContent = infos(id).nom;
  $('select', coin).value = id;
  const image = $('img', coin);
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

function choisirQuartiers(nouveaux) {
  choisis = { ...choisis, ...nouveaux };
  memoire.ecrire('quartiers', JSON.stringify(choisis));
}

function partager(clique) {
  const quartiers = villes.map(quartier);
  const lignes = vols.map((vol, cote) => {
    const ou = quartiers[cote] ? `, ${quartiers[cote].nom}` : '';
    return (
      `${cote + 1}. ${noms()[cote]}${ou} : ${euros(vol.total)} par personne (${composition(vol)}), ` +
      `${texteTrajets(vol).toLowerCase()}, du ${dates(vol.cle)}`
    );
  });
  const texte = [`${noms().join(' ou ')} ?`, lignes.join('\n'), 'Vote 1 ou 2.', 'Le duel complet :'].join('\n\n');
  const choix = { valise: avecValise(), logement: compte() ?? 'aucun', quartiers: quartiers.map((q) => q?.id), sens };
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
  $$('#duel .coin select').forEach((liste, cote) => {
    liste.innerHTML = options;
    liste.addEventListener('change', () => {
      const nouvelles = [...villes];
      if (liste.value === villes[1 - cote]) nouvelles.reverse(); // la même ville des deux côtés : on échange
      nouvelles[cote] = liste.value;
      choisirVilles(nouvelles);
    });
  });
  $('#avec-valise').checked = memoire.lire('valise') !== 'non';
  $('#avec-valise').addEventListener('change', () => {
    memoire.ecrire('valise', avecValise() ? 'oui' : 'non');
    montrerDuel();
  });
  $('#points').addEventListener('change', (e) => {
    const cote = [...$$('#points select')].indexOf(e.target);
    choisirQuartiers({ [villes[cote]]: e.target.value });
    montrerDuel();
  });
  ecouterDetail($('#points'), {
    surSens(nouveau) {
      sens = nouveau;
      montrerDuel();
    },
  });
  $('#envoyer-duel').addEventListener('click', (e) => partager(e.currentTarget));
  const derniers = memoire.lire('duel')?.split('.');
  villes = valides(derniers) ? derniers : choix.slice(0, 2);
  try {
    choisis = JSON.parse(memoire.lire('quartiers')) ?? {};
  } catch {
    /* mémoire abîmée : les quartiers les moins chers */
  }
  const dernier = memoire.lire('logement');
  segment($('#logement'), dernier === 'aucun' || TYPES[dernier] ? dernier : 'hotel', (type) => {
    logement = type;
    memoire.ecrire('logement', type);
    montrerDuel();
  });
}

// Quelqu'un a reçu le lien d'un duel. Renvoie vrai si l'adresse en contenait un.
export function ouvrirDuelPartage() {
  const recu = lireDuel(location.hash);
  if (!recu) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (valides(recu.villes)) {
    // Les mêmes prix que la personne qui l'envoie.
    $('#avec-valise').checked = recu.valise;
    sens = recu.sens;
    choisirQuartiers(Object.fromEntries(recu.villes.map((id, cote) => [id, recu.quartiers[cote]])));
    choisirVilles(recu.villes);
    $(`#logement [data-v="${recu.logement}"]`).click();
    $('#duel').scrollIntoView();
  }
  return true;
}
