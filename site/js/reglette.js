// Le haut de la page : le prix en grand et la réglette. Chaque cran coûte plus cher mais fait gagner du temps.
// Elle choisit le vol aller, ou un retour pour cet aller.
import { creerAchat, majBoutonsDuHaut } from './achat.js';
import { choisis, retenir, suivreLesChoix } from './choisis.js';
import { allersUtiles } from './choix.js';
import { detail, ecouterDetail } from './detail.js';
import { datesIdeales, etat, toutesLesOffres, volAffiche } from './etat.js';
import { parOu } from './lieux.js';
import { $, $$, animer, garderFocus, retirerImagesCassees } from './page.js';
import {
  avecRetour,
  referenceDe,
  retoursDe,
  retrouver,
  texteDuree,
  texteTrajets,
  trajetDe,
  trouverAller,
} from './retour.js';
import { duree, echapper, escales, euros, periode } from './textes.js';
import { montrerVerdict } from './veille.js';
import { tracer } from './voyage.js';

// ---------- Les crans ----------
const surRetour = () => etat.sens === 'retour';
const crans = () => (surRetour() ? retoursDe(volAffiche()) : etat.crans);
const cranChoisi = () => (surRetour() ? (volAffiche().retours?.choisi ?? 0) : etat.cran);

// La place d'un cran sur la réglette, de 0 à 1.
const dernier = () => crans().length - 1;
const position = (cran) => (dernier() > 0 ? cran / dernier() : 0);

function choisirCran(cran) {
  if (surRetour()) choisirRetour(cran);
  else {
    etat.cran = cran;
    montrerVol();
    garder();
  }
}

function choisirRetour(i) {
  etat.crans[etat.cran] = avecRetour(volAffiche(), i);
  montrerVol();
  garder();
}

// Le choix retenu pour cette ville. Rien si c'est le moins cher : il pourra changer au prochain scan.
const choixAffiche = () => (etat.cran === 0 && !volAffiche().retours?.choisi ? undefined : referenceDe(volAffiche()));
const garder = () => retenir('vols', etat.ville, choixAffiche());

// Cale la réglette sur un vol, ou sur le moins cher si on n'en donne pas. Renvoie faux si ce vol n'y est pas.
function caler(voulu) {
  const cran = voulu ? trouverAller(etat.crans, voulu) : 0;
  if (cran < 0 || !etat.crans.length) return false;
  etat.cran = cran;
  etat.crans[cran] = voulu ? retrouver(etat.crans, voulu) : avecRetour(volAffiche(), 0);
  return true;
}

function choisirSens(sens) {
  etat.sens = sens;
  montrerCrans();
  montrerVol();
}

export function preparerReglette() {
  Object.assign(etat, { crans: allersUtiles(toutesLesOffres(), datesIdeales()), cran: 0, sens: 'aller' });
  caler(choisis.vols[etat.ville]);
  montrerCrans();
  montrerVol();
}

// Met la réglette sur un vol reçu par un lien, s'il y est.
export function allerAuVol({ cle, code, retour }) {
  if (!caler([cle, code, retour].filter(Boolean).join('.'))) return;
  choisirSens('aller');
  garder();
}

// ---------- L'affichage ----------
function montrerCrans() {
  const reperes = (balise, texte) =>
    crans()
      .map((vol, i) => `<${balise} style="left:${position(i) * 100}%">${texte(vol)}</${balise}>`)
      .join('');
  $('#reglage').hidden = !etat.crans.length;
  $('#reglette').hidden = crans().length < 2;
  $('#crans').innerHTML = reperes('i', () => '');
  $('#durees').innerHTML = reperes('span', (vol) => duree(vol.duree));
  $('#durees').classList.toggle('serre', crans().length > 4);
  $('#curseur').setAttribute('aria-label', `Vol ${etat.sens}, du moins cher au plus rapide`);
  $('#seul').hidden = crans().length > 1;
  $('#seul').textContent = crans().length
    ? `Aucun autre ${etat.sens} ne fait gagner assez de temps pour son prix.`
    : "Filou n'a pas encore cherché ce retour. Il le fera tout seul à un prochain scan.";
  glisser();
}

// La réglette glisse jusqu'au cran choisi.
let arreterReglette = () => {};
function glisser() {
  arreterReglette();
  const curseur = $('#curseur');
  const depart = Number(curseur.value);
  const ecart = position(cranChoisi()) - depart;
  if (ecart) arreterReglette = animer(260, (t) => (curseur.value = depart + ecart * t));
}

function montrerVol() {
  const vol = volAffiche();
  $('#trajet').hidden = !vol;
  majBoutonsDuHaut();
  if (!vol) {
    $('#prix').textContent = '';
    $('#phrase').textContent = 'Pas encore de prix. Ils arrivent au prochain scan.';
    return;
  }
  montrerPrix(vol.prix);
  montrerPhrase(vol);
  $('.hero').dataset.sens = etat.sens;
  for (const bouton of $$('#reglage .sens button')) {
    bouton.setAttribute('aria-pressed', bouton.dataset.sens === etat.sens);
    $('small', bouton).textContent = texteDuree(vol, bouton.dataset.sens);
  }
  $('#curseur').setAttribute('aria-valuetext', `${euros(vol.prix)}. ${texteTrajets(vol)}. ${escales(vol.escales)}`);
  $$('#durees span').forEach((x, i) => x.classList.toggle('ici', i === cranChoisi()));
  garderFocus($('#vol'), () => ($('#vol').innerHTML = detail(vol, etat.sens)));
  $('#vol').append(creerAchat(vol));
  retirerImagesCassees($('#vol'));
  montrerVerdict();
  tracer();
}

// Les chiffres défilent jusqu'au nouveau prix.
let arreterChiffres = () => {};
function montrerPrix(prix) {
  arreterChiffres();
  const boite = $('#prix');
  const avant = Number(boite.dataset.n) || prix;
  boite.dataset.n = prix;
  arreterChiffres = animer(420, (t) => (boite.textContent = euros(avant + (prix - avant) * t)));
}

function montrerPhrase(vol) {
  const trajet = trajetDe(vol, etat.sens);
  const compagnie = trajet?.compagnie.replace(/ (Airlines|Air Lines|Airways)\b/g, '');
  $('#phrase').innerHTML = `
    <span class="lu">${euros(vol.prix)} aller-retour. ${texteTrajets(vol)}. </span>
    <span class="une">${trajet ? `<b>${echapper(parOu(trajet))}</b>, ${echapper(compagnie)}` : '<b>Retour à vérifier</b>'}</span>
    ${echapper(periode(vol.cle))}`;
}

// ---------- Les gestes ----------
export function brancherReglette() {
  // Un vol choisi ailleurs, par exemple dans le duel : la réglette le suit.
  suivreLesChoix(() => {
    const voulu = choisis.vols[etat.ville];
    if (!volAffiche() || choixAffiche() === voulu || !caler(voulu)) return;
    montrerCrans();
    montrerVol();
  });
  const curseur = $('#curseur');
  // Pendant que le doigt glisse, le vol change dès qu'on passe un nouveau cran.
  curseur.addEventListener('input', () => {
    arreterReglette();
    const cran = Math.round(curseur.value * dernier());
    if (cran !== cranChoisi()) choisirCran(cran);
  });
  curseur.addEventListener('change', glisser);
  curseur.addEventListener('keydown', (e) => {
    const cran = cranChoisi();
    const cible = {
      ArrowLeft: cran - 1,
      ArrowDown: cran - 1,
      ArrowRight: cran + 1,
      ArrowUp: cran + 1,
      Home: 0,
      End: dernier(),
    }[e.key];
    if (cible === undefined) return;
    e.preventDefault();
    if (cible === cran || !crans()[cible]) return;
    choisirCran(cible);
    glisser();
  });
  ecouterDetail($('#reglage'), { surSens: choisirSens });
  ecouterDetail($('#vol'), {
    surSens: choisirSens,
    surRetour(i) {
      choisirRetour(i);
      glisser();
    },
  });
}
