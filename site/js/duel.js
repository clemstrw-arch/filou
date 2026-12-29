// La section « Le duel » : deux villes côte à côte, point par point.
import { habituelDe } from './avis.js';
import { trier } from './choix.js';
import { boutonsSens, ecouterDetail } from './detail.js';
import { datesIdeales, etat, toutesLesOffres } from './etat.js';
import { fermerFeuille } from './feuille.js';
import { parOu } from './lieux.js';
import { exemples, methode, quartierRetenu, quartiersConnus, TYPES } from './logement.js';
import { adresseDuel, champion, comparer, lireDuel, referenceDe, resultat, retrouver } from './match.js';
import { adresseVol } from './offre.js';
import { $, $$, garderFocus, memoire, segment } from './page.js';
import { adressePage, envoyer } from './partage.js';
import { creditPhoto, photoDe } from './photo.js';
import { retourChoisi, texteDuree, texteTrajets, trajetDe } from './retour.js';
import { dates, echapper, enumerer, escales, euros } from './textes.js';

let villes = []; // les identifiants des deux villes
let vols = []; // le vol comparé pour chacune
let sens = 'aller'; // le trajet comparé, à l'aller ou au retour
let logement = 'aucun'; // ou un des TYPES

// Ce que la personne a choisi dans chaque ville : { miami: 'brickell' } et { miami: référence d'un vol }.
const choisis = { quartiers: {}, vols: {} };

const infos = (id) => etat.donnees.destinations[id];
const noms = () => villes.map((id) => infos(id).nom);

// Un logement ne compte que si on connaît son prix dans les deux villes.
const connu = (type) => type in TYPES && villes.every((id) => quartiersConnus(infos(id), type).length);
const compte = () => (connu(logement) ? logement : null);
const quartier = (id) => compte() && quartierRetenu(infos(id), logement, choisis.quartiers[id]);

// Tous les voyages possibles vers une ville, du moins cher au plus cher.
const voyagesDe = (id) => trier(toutesLesOffres(infos(id)), datesIdeales(infos(id)));

// Le vol choisi pour cette ville, sinon le moins cher.
function volDe(id) {
  const voyages = voyagesDe(id);
  const vol = (choisis.vols[id] && retrouver(voyages, choisis.vols[id])) || voyages[0];
  const nuitee = quartier(id)?.[logement].nuit ?? null;
  return champion(vol, { habituel: habituelDe(vol, infos(id)), nuitee, sens });
}

// ---------- Les listes de choix ----------
// Une pastille qui ouvre la liste du téléphone. "pour" est ce qu'on choisit : 'vols' ou 'quartiers'.
const liste = ({ pour, nom, texte, options }) => `<label class="pastille-liste">
    <span>${echapper(texte)}</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>
    <select data-pour="${pour}" aria-label="${echapper(nom)}">${options}</select></label>`;

const option = (valeur, nom, choisie) =>
  `<option value="${echapper(valeur)}"${valeur === choisie ? ' selected' : ''}>${echapper(nom)}</option>`;

function listeQuartiers(vol, id) {
  if (!compte()) return '';
  const { id: choisi, nom } = quartier(id);
  const options = quartiersConnus(infos(id), logement).map((q) =>
    option(q.id, `${q.nom}, ${euros(q[logement].nuit)}`, choisi),
  );
  return liste({ pour: 'quartiers', nom: `Quartier de ${infos(id).nom}`, texte: nom, options: options.join('') });
}

// "752 €, French bee, direct, aller 9 h 50, retour 8 h 55"
function resumeVol(vol) {
  const retour = retourChoisi(vol) && `retour ${texteDuree(vol, 'retour')}`;
  const aller = `aller ${texteDuree(vol, 'aller')}`;
  return [euros(vol.prix), vol.compagnie, escales(vol.escales).toLowerCase(), aller, retour].filter(Boolean).join(', ');
}

// Le moins cher, puis tous les vols, date par date.
function listeVols(vol, id) {
  const voyages = voyagesDe(id);
  const choisi = choisis.vols[id] ? referenceDe(vol) : '';
  const parDates = [...new Set(voyages.map((v) => v.cle))].sort().map((cle) => {
    const options = voyages.filter((v) => v.cle === cle).map((v) => option(referenceDe(v), resumeVol(v), choisi));
    return `<optgroup label="Du ${echapper(dates(cle))}">${options.join('')}</optgroup>`;
  });
  const options = option('', `Le moins cher\u00a0: ${euros(voyages[0].prix)}`, choisi) + parDates.join('');
  return liste({ pour: 'vols', nom: `Vol pour ${infos(id).nom}`, texte: vol.compagnie, options });
}

function retenir(quoi, id, valeur) {
  choisis[quoi][id] = valeur || undefined;
  memoire.ecrire(quoi, JSON.stringify(choisis[quoi]));
}

// Depuis le détail d'un vol : il représente sa ville dans le duel, à la place de la première si elle n'y était pas.
export function mettreAuDuel(id, vol) {
  retenir('vols', id, referenceDe(vol));
  if ($('#fiche').open) fermerFeuille();
  choisirVilles(villes.includes(id) ? villes : [id, villes[1]]);
  $('#duel').scrollIntoView();
}

// ---------- Ce qu'on compare ----------
// "vol 752 € et hôtel 720 €"
const composition = (vol) =>
  vol.logement ? enumerer([`vol ${euros(vol.prix)}`, `${TYPES[logement].nom} ${euros(vol.logement)}`]) : 'vol seul';

function texteHabituel(ecart) {
  if (ecart === null) return 'Inconnu';
  if (ecart === 0) return 'Pareil';
  return `${ecart < 0 ? '−' : '+'}${Math.abs(ecart)}\u00a0%`;
}

// "1 escale à Copenhague, retour 29 h 00" : un aller court peut cacher un très long retour.
function noteTrajet(vol) {
  const trajet = trajetDe(vol, sens);
  const autreSens = sens === 'aller' ? 'retour' : 'aller';
  return `${trajet ? parOu(trajet) : 'pas encore cherché'}, ${autreSens} ${texteDuree(vol, autreSens)}`;
}

// Pour chaque ligne : son nom, le point en jeu s'il y en a un, la valeur et sa précision.
// "choix" se règle pour les deux villes, "avant" pour une seule.
const LIGNES = [
  {
    nom: 'Choisis ton vol',
    avant: listeVols,
    valeur: (vol) => euros(vol.prix),
    note: (vol) => `du ${dates(vol.cle)}`,
  },
  { nom: 'Prix par personne', point: 'prix', valeur: (vol) => euros(vol.total), note: composition },
  {
    nom: 'Trajet',
    point: 'trajet',
    choix: () => boutonsSens(sens),
    valeur: (vol) => texteDuree(vol, sens),
    note: noteTrajet,
  },
  {
    nom: "Prix du vol par rapport à d'habitude",
    point: 'affaire',
    valeur: (vol) => texteHabituel(vol.ecartHabituel),
    note: ({ habituel }) => habituel && `${habituel[0]} à ${euros(habituel[1])}`,
  },
  {
    nom: 'Sur place',
    avant: listeQuartiers,
    valeur: (vol) => `${vol.nuits} nuits`,
    note: (vol, id) =>
      compte() && `${euros(quartier(id)[logement].nuit)} la nuit, en partageant à ${etat.donnees.reglages.parLogement}`,
  },
];

// ---------- L'affichage ----------
function montrerDuel() {
  $('#logement').hidden = !Object.keys(TYPES).some(connu);
  vols = villes.map(volDe);
  const { gagnants, score } = comparer(...vols);
  $$('#duel .coin').forEach((coin, cote) => montrerCoin(coin, villes[cote]));
  $('#score').innerHTML = `${score[0]}<i>à</i>${score[1]}`;
  const ligne = ({ nom, point, choix, avant, valeur, note }) => {
    const cellule = (vol, cote) => `<p class="${point && gagnants[point] === cote ? 'gagne' : ''}">
      ${avant?.(vol, villes[cote]) || ''}<span class="lu">${echapper(noms()[cote])} : </span><b>${echapper(valeur(vol, villes[cote]))}</b>
      <small>${echapper(note(vol, villes[cote]) || '')}</small></p>`;
    return `<li><h3>${nom}</h3>${choix?.() ?? ''}${vols.map(cellule).join('')}</li>`;
  };
  garderFocus($('#points'), () => ($('#points').innerHTML = LIGNES.map(ligne).join('')));
  const { titre, raison } = resultat(vols, noms());
  $('#resultat').innerHTML = `<strong>${echapper(titre)}</strong> ${echapper(raison)}`;
  $('#voir-duel').innerHTML = villes
    .map((id, cote) => {
      const vol = vols[cote];
      const adresse = adresseVol(id, vol.cle, vol.vols, retourChoisi(vol)?.vols);
      return `<a class="bouton clair" href="${echapper(adresse)}">Voir ${echapper(infos(id).nom)}</a>`;
    })
    .join('');
  montrerExemples();
  $('#note-duel').textContent = `Valise en soute pas comptée. ${noteLogement()}`;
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
  const choix = {
    logement: compte() ?? 'aucun',
    quartiers: quartiers.map((q) => q?.id),
    sens,
    vols: villes.map((id, cote) => choisis.vols[id] && referenceDe(vols[cote])),
  };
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
  $('#points').addEventListener('change', (e) => {
    const cote = [...$$('select', e.target.closest('li'))].indexOf(e.target);
    retenir(e.target.dataset.pour, villes[cote], e.target.value);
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
  for (const quoi of Object.keys(choisis)) {
    try {
      Object.assign(choisis[quoi], JSON.parse(memoire.lire(quoi)));
    } catch {
      /* mémoire abîmée : le quartier et le vol les moins chers */
    }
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
    // Les mêmes choix que la personne qui l'envoie.
    sens = recu.sens;
    recu.villes.forEach((id, cote) => {
      retenir('quartiers', id, recu.quartiers[cote]);
      retenir('vols', id, recu.vols[cote]);
    });
    choisirVilles(recu.villes);
    $(`#logement [data-v="${recu.logement}"]`).click();
    $('#duel').scrollIntoView();
  }
  return true;
}
