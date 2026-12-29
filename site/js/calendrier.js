// Le calendrier des prix et la liste des vols d'une date.
import { creerAchat } from './achat.js';
import { avis } from './avis.js';
import { ajouter, cle } from './dates.js';
import { detail, ecouterDetail, ligneVol } from './detail.js';
import { datesIdeales, destination, etat, offres } from './etat.js';
import { ouvrirFeuille } from './feuille.js';
import { codeVol } from './offre.js';
import { $, $$, garderFocus, retirerImagesCassees } from './page.js';
import { avecRetour, retoursDe } from './retour.js';
import { dateLongue, euros, jourCourt, periode } from './textes.js';

const estDirect = (vol) => vol.escales === 0;
const directsSeulement = () => $('#direct').checked;

// Le vol le moins cher pour ces dates, en tenant compte du filtre "Vols directs".
const meilleur = (cle) => offres(cle).find((vol) => !directsSeulement() || estDirect(vol));

// Au départ, le calendrier montre les dates idéales, ou celles du vol le moins cher.
export function choisirDatesDeDepart() {
  etat.dates = meilleur(datesIdeales()) ? datesIdeales() : (etat.crans[0]?.cle ?? null);
}

export function montrerCalendrier() {
  const { fenetre } = etat.donnees.reglages;
  const { nuits, seuil, paires } = destination();
  const prix = Object.keys(paires)
    .map((cle) => meilleur(cle)?.prix)
    .filter(Boolean);
  const podium = [...new Set(prix.filter((p) => p >= seuil))].sort((a, b) => a - b).slice(0, 3);
  const couleur = (p) => (p < seuil ? 'sous' : `r${podium.indexOf(p) + 1}`);

  const departs = [];
  for (let d = fenetre.debut; ajouter(d, nuits.min) <= fenetre.fin; d = ajouter(d, 1)) departs.push(d);
  const durees = [];
  for (let n = nuits.min; n <= nuits.max; n++) durees.push(n);

  const vides = new Set(); // sortes de cases sans prix, à expliquer dans la légende
  const cellule = (depart, n) => {
    const retour = ajouter(depart, n);
    if (retour > fenetre.fin) return '<td></td>';
    const dates = cle(depart, retour);
    const vol = meilleur(dates);
    if (!vol) {
      const [signe, sens] = paires[dates] ? ['–', 'Aucun vol trouvé'] : ['?', 'Pas encore vérifié'];
      vides.add(signe);
      return `<td><span class="rien" title="${sens}">${signe}</span></td>`;
    }
    const ideal = dates === datesIdeales();
    const description = `${dateLongue(depart)} au ${dateLongue(retour)}, ${euros(vol.prix)}${ideal ? ', tes dates' : ''}`;
    return `<td><button type="button" class="${couleur(vol.prix)}${ideal ? ' ideal' : ''}" data-cle="${dates}"
      aria-pressed="${dates === etat.dates}" aria-label="${description}">${vol.prix}</button></td>`;
  };
  const ligne = (depart) =>
    `<tr><th scope="row">${jourCourt(depart)}</th>${durees.map((n) => cellule(depart, n)).join('')}</tr>`;

  $('#calendrier').innerHTML = `
    <caption>Prix aller-retour en euros. Touche un prix pour voir ses vols.</caption>
    <thead><tr><th scope="col">Départ</th>${durees.map((n) => `<th scope="col">${n}<br>nuits</th>`).join('')}</tr></thead>
    <tbody>${departs.map(ligne).join('')}</tbody>`;

  const sousLeSeuil = prix.some((p) => p < seuil);
  $('#legende').innerHTML = [
    sousLeSeuil && `<i class="sous"></i>Sous ${euros(seuil)}`,
    `<i class="r1"></i><i class="r2"></i><i class="r3"></i>${sousLeSeuil ? 'Les 3 suivants' : 'Les 3 meilleurs prix'}`,
    '<i class="point"></i>Tes dates',
    vides.has('?') && '? Pas encore vérifié',
    vides.has('–') && '– Aucun vol',
  ]
    .filter(Boolean)
    .map((x) => `<div>${x}</div>`)
    .join('');
}

// Remplit une boîte avec les vols des dates choisies. "code" et "retour" désignent un vol précis à montrer en premier.
function montrerVols(boite, { code, retour } = {}) {
  const vols = etat.dates ? offres(etat.dates) : [];
  if (!vols.length) {
    boite.innerHTML = '<p class="vide">Touche un prix du calendrier pour voir ses vols.</p>';
    return;
  }
  const voulu = (vol) => (code ? codeVol(vol.vols) === code : !directsSeulement() || estDirect(vol));
  let choisi = Math.max(0, vols.findIndex(voulu));
  let sens = 'aller';
  const choisirRetour = (i) => (vols[choisi] = avecRetour(vols[choisi], i));
  if (retour) choisirRetour(retoursDe(vols[choisi]).findIndex((r) => codeVol(r.vols) === retour));

  const choix = ({ compagnie, escales: nombre, duree: minutes, prix }, i) =>
    ligneVol({ nom: `offre-${boite.id}`, i, choisi, compagnie, nombre, minutes, prix });
  boite.innerHTML = `
    <h3>${periode(etat.dates)}</h3>
    <fieldset class="offres"><legend class="lu">Vols disponibles</legend>${vols.map(choix).join('')}</fieldset>
    <div class="dans"></div>`;
  const dans = $('.dans', boite);
  const montrer = () =>
    garderFocus(dans, () => {
      const vol = vols[choisi];
      const { titre, raison } = avis(vol);
      dans.innerHTML = `<p class="avis"><b>${titre}.</b> ${raison}</p>${detail(vol, sens)}`;
      dans.prepend(creerAchat(vol));
      retirerImagesCassees(boite);
    });
  $('.offres', boite).addEventListener('change', (e) => {
    choisi = Number(e.target.value);
    montrer();
  });
  ecouterDetail(dans, {
    surSens(nouveau) {
      sens = nouveau;
      montrer();
    },
    surRetour(i) {
      choisirRetour(i);
      montrer();
    },
  });
  montrer();
}

export const montrerPanneau = (voulu) => montrerVols($('#panneau'), voulu);

// Sur ordinateur, les vols sont dans le panneau à côté du calendrier. Sur téléphone, dans une feuille qui monte.
// Renvoie la boîte où ils sont affichés.
export function ouvrirVols(voulu) {
  montrerPanneau(voulu);
  if (matchMedia('(min-width:900px)').matches) return $('#panneau');
  montrerVols($('#contenu'), voulu);
  ouvrirFeuille();
  return $('#contenu');
}

export function brancherCalendrier() {
  $('#direct').addEventListener('change', () => {
    montrerCalendrier();
    montrerPanneau();
  });
  $('#calendrier').addEventListener('click', (e) => {
    const bouton = e.target.closest('button');
    if (!bouton) return;
    etat.dates = bouton.dataset.cle;
    for (const b of $$('#calendrier button')) b.setAttribute('aria-pressed', b === bouton);
    ouvrirVols();
  });
}
