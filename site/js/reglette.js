// Le haut de la page : le prix en grand et la réglette, où chaque cran coûte plus cher mais fait gagner du temps.
import { creerAchat, majBoutonsDuHaut } from './achat.js';
import { utiles } from './choix.js';
import { datesDe, ecart } from './dates.js';
import { detail } from './detail.js';
import { datesIdeales, etat, toutesLesOffres, volAffiche } from './etat.js';
import { parOu } from './lieux.js';
import { $, $$, animer, retirerImagesCassees } from './page.js';
import { duree, echapper, escales, euros, periode } from './textes.js';
import { montrerVerdict } from './veille.js';
import { tracer } from './voyage.js';

const GAIN_MIN = 0.5; // un cran doit faire gagner au moins une demi-heure
const PRIX_HEURE = 20; // ce que vaut une heure de voyage en moins, pour choisir le cran de départ

export function preparerReglette() {
  const [depart, retour] = datesDe(datesIdeales());
  const loin = (vol) => {
    const [d, r] = datesDe(vol.cle);
    return Math.abs(ecart(d, depart)) + Math.abs(ecart(r, retour));
  };
  const vols = toutesLesOffres()
    .filter((vol) => vol.duree)
    .sort((a, b) => a.prix - b.prix || a.duree - b.duree || loin(a) - loin(b));
  etat.crans = utiles(vols, { gainMin: GAIN_MIN });

  const cout = (vol) => vol.prix + (vol.duree / 60) * PRIX_HEURE;
  etat.cran = etat.crans.reduce((mieux, vol, i, crans) => (cout(vol) < cout(crans[mieux]) ? i : mieux), 0);

  const repere = (balise, texte) => (vol, i) =>
    `<${balise} style="left:${position(i) * 100}%">${texte(vol)}</${balise}>`;
  $('#reglage').hidden = etat.crans.length < 2;
  $('#crans').innerHTML = etat.crans.map(repere('i', () => '')).join('');
  $('#durees').innerHTML = etat.crans.map(repere('span', (vol) => duree(vol.duree))).join('');
  allerAuCran(etat.cran);
}

// La place d'un cran sur la réglette, de 0 à 1.
const dernier = () => etat.crans.length - 1;
const position = (cran) => (dernier() > 0 ? cran / dernier() : 0);

export function allerAuCran(cran) {
  etat.cran = cran;
  $('#curseur').value = position(cran);
  montrerVol();
}

export function brancherReglette() {
  const curseur = $('#curseur');
  // Pendant que le doigt glisse, le vol change dès qu'on passe un nouveau cran.
  curseur.addEventListener('input', () => {
    const cran = Math.round(curseur.value * dernier());
    if (cran === etat.cran) return;
    etat.cran = cran;
    montrerVol();
  });
  // Quand il lâche, la réglette glisse jusqu'au cran.
  curseur.addEventListener('change', () => {
    const depart = Number(curseur.value);
    const arrivee = position(etat.cran);
    animer(220, (t) => (curseur.value = depart + (arrivee - depart) * t));
  });
  curseur.addEventListener('keydown', (e) => {
    const { cran } = etat;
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
    if (cible !== cran && etat.crans[cible]) allerAuCran(cible);
  });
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
  $('#curseur').setAttribute('aria-valuetext', `${euros(vol.prix)}, ${duree(vol.duree)}, ${escales(vol.escales)}`);
  $$('#durees span').forEach((x, i) => x.classList.toggle('ici', i === etat.cran));
  $('#vol').innerHTML = detail(vol);
  $('#vol').append(creerAchat(vol));
  retirerImagesCassees($('#vol'));
  montrerVerdict();
  tracer(vol);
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
  const compagnie = vol.compagnie.replace(/ (Airlines|Air Lines|Airways)\b/g, '');
  $('#phrase').innerHTML = `
    <span class="lu">${euros(vol.prix)} aller-retour. </span>
    <span class="une"><b>${echapper(parOu(vol))}</b>, ${echapper(compagnie)}</span>
    <span class="lu"> ${duree(vol.duree)}. </span>${echapper(periode(vol.cle))}`;
}
