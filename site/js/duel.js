// La section « Le duel » : la ville et le vol de la réglette à gauche, une autre ville en face.
import { habituelDe } from './avis.js';
import { choisis, retenir, suivreLesChoix } from './choisis.js';
import { allersUtiles } from './choix.js';
import { boutonsSens, ecouterDetail } from './detail.js';
import { datesIdeales, etat, toutesLesOffres } from './etat.js';
import { fermerFeuille } from './feuille.js';
import { parOu } from './lieux.js';
import { exemples, methode, quartierRetenu, quartiersConnus, TYPES } from './logement.js';
import { adresseDuel, champion, comparer, lireDuel, resultat } from './match.js';
import { adresseVol } from './offre.js';
import { $, $$, garderFocus, memoire, segment } from './page.js';
import { adressePage, envoyer } from './partage.js';
import { creditPhoto, photoDe } from './photo.js';
import { referenceDe, retourChoisi, retrouver, texteDuree, texteTrajets, trajetDe, trouverAller } from './retour.js';
import { dates, echapper, enumerer, euros } from './textes.js';

let villes = []; // les identifiants des deux villes : celle du haut de la page, puis celle d'en face
let vols = []; // le vol comparé pour chacune
let sens = 'aller'; // le trajet comparé, à l'aller ou au retour
let logement = 'aucun'; // ou un des TYPES

const infos = (id) => etat.donnees.destinations[id];
const noms = () => villes.map((id) => infos(id).nom);

// Un logement ne compte que si on connaît son prix dans les deux villes.
const connu = (type) => type in TYPES && villes.every((id) => quartiersConnus(infos(id), type).length);
const compte = () => (connu(logement) ? logement : null);
const quartier = (id) => compte() && quartierRetenu(infos(id), logement, choisis.quartiers[id]);

// Le vol choisi pour cette ville, sinon le moins cher.
function volDe(id) {
  const vol = (choisis.vols[id] && retrouver(toutesLesOffres(infos(id)), choisis.vols[id])) || crans(id)[0];
  const nuitee = quartier(id)?.[logement].nuit ?? null;
  return champion(vol, { habituel: habituelDe(vol, infos(id)), nuitee, sens });
}

// Les vols de la réglette pour cette ville.
const crans = (id) => allersUtiles(toutesLesOffres(infos(id)), datesIdeales(infos(id)));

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

// Ce qu'on retient quand un vol est choisi. Rien si c'est le moins cher : il pourra changer au prochain scan.
const aRetenir = (vol, id) => (referenceDe(vol) === referenceDe(crans(id)[0]) ? '' : referenceDe(vol));

// Les mêmes vols que sur la réglette, plus celui choisi dans le calendrier s'il n'y est pas.
function listeVols(vol, id) {
  const vols = crans(id);
  const place = trouverAller(vols, referenceDe(vol));
  if (place < 0) vols.push(vol);
  else vols[place] = vol; // avec le retour choisi
  const options = vols.map((v) =>
    option(aRetenir(v, id), `${euros(v.prix)}, ${v.compagnie}, ${texteDuree(v, 'aller')}`, aRetenir(vol, id)),
  );
  return liste({ pour: 'vols', nom: `Vol pour ${infos(id).nom}`, texte: vol.compagnie, options: options.join('') });
}

// Depuis le détail d'un vol : il représente la ville du haut dans le duel.
export function mettreAuDuel(vol) {
  if ($('#fiche').open) fermerFeuille();
  retenir('vols', etat.ville, aRetenir(vol, etat.ville));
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
  $('#duel').hidden = !villes.every(aDesVols);
  if ($('#duel').hidden) return;
  $('#logement').hidden = !Object.keys(TYPES).some(connu);
  vols = villes.map(volDe);
  const { gagnants, score } = comparer(...vols);
  $$('#duel .coin').forEach((coin, cote) => montrerCoin(coin, cote));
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

// À gauche on peut prendre n'importe quelle ville, en face toutes sauf celle de gauche.
function montrerCoin(coin, cote) {
  const id = villes[cote];
  $('.nom', coin).textContent = infos(id).nom;
  $('select', coin).innerHTML = Object.keys(etat.donnees.destinations)
    .filter((autre) => aDesVols(autre) && (cote === 0 || autre !== villes[0]))
    .map((autre) => option(autre, infos(autre).nom, id))
    .join('');
  const image = $('img', coin);
  const photo = photoDe(id);
  image.hidden = !photo;
  if (!photo || image.dataset.v === id) return;
  image.dataset.v = id;
  image.style.objectPosition = photo.cadre;
  image.src = photo.petite;
}

// La ville du haut de la page passe à gauche. Si elle était déjà en face, les deux échangent leur place.
export function suivreLaVille() {
  if (!villes.length) return;
  const [avant, enFace] = villes;
  villes[0] = etat.ville;
  choisirEnFace(enFace === etat.ville ? avant : enFace);
}

function choisirEnFace(id) {
  villes[1] = id;
  memoire.ecrire('enFace', id);
  montrerDuel();
}

const choisirEnHaut = (id) => $(`#villes [data-v="${id}"]`).click();

// Changer la ville ou le vol de gauche change aussi le haut de la page : le duel reste quand même sous les yeux.
function sansBouger(changer) {
  const place = () => $('#duel').getBoundingClientRect().top;
  const avant = place();
  changer();
  scrollBy({ top: place() - avant, behavior: 'instant' });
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
const aDesVols = (id) => toutesLesOffres(infos(id)).length > 0;

export function preparerDuel() {
  const autres = Object.keys(etat.donnees.destinations).filter((id) => id !== etat.ville);
  if (!autres.length) return;
  const derniere = memoire.lire('enFace');
  villes = [etat.ville, autres.includes(derniere) ? derniere : autres[0]];

  const [gauche, enFace] = $$('#duel .coin select');
  gauche.addEventListener('change', () => sansBouger(() => choisirEnHaut(gauche.value)));
  enFace.addEventListener('change', () => choisirEnFace(enFace.value));
  $('#points').addEventListener('change', (e) => {
    const cote = [...$$('select', e.target.closest('li'))].indexOf(e.target);
    sansBouger(() => retenir(e.target.dataset.pour, villes[cote], e.target.value));
  });
  suivreLesChoix(montrerDuel);
  ecouterDetail($('#points'), {
    surSens(nouveau) {
      sens = nouveau;
      montrerDuel();
    },
  });
  $('#envoyer-duel').addEventListener('click', (e) => partager(e.currentTarget));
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
  const [gauche, enFace] = recu.villes;
  if (gauche !== enFace && recu.villes.every((id) => infos(id) && aDesVols(id))) {
    // Les mêmes choix que la personne qui l'envoie.
    sens = recu.sens;
    recu.villes.forEach((id, cote) => {
      retenir('quartiers', id, recu.quartiers[cote]);
      retenir('vols', id, recu.vols[cote]);
    });
    choisirEnHaut(gauche);
    choisirEnFace(enFace);
    $(`#logement [data-v="${recu.logement}"]`).click();
    $('#duel').scrollIntoView();
  }
  return true;
}
