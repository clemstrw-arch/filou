// Charge les prix écrits par le scan dans data/deals.json et met la page en route.
import { brancherAchats } from './achat.js';
import { montrerAilleurs } from './ailleurs.js';
import {
  brancherCalendrier,
  choisirDatesDeDepart,
  montrerCalendrier,
  montrerPanneau,
  ouvrirVols,
} from './calendrier.js';
import { montrerCourbe } from './courbe.js';
import { brancherDetails } from './detail.js';
import { ouvrirDuelPartage, preparerDuel } from './duel.js';
import { destination, etat, offres } from './etat.js';
import { montrerEtapes } from './etapes.js';
import { brancherFeuille } from './feuille.js';
import { codeVol, lireAdresse } from './offre.js';
import { $, $$, memoire, segment } from './page.js';
import { heureSurPlace, montrerPhoto } from './photo.js';
import { allerAuCran, brancherReglette, preparerReglette } from './reglette.js';
import { retourChoisi } from './retour.js';
import { depuis, echapper, texteQuotas } from './textes.js';
import { majRebours, montrerSeuil, preparerRebours } from './veille.js';
import { demarrerGlobe } from './voyage.js';

async function chargerPrix() {
  const reponse = await fetch('data/deals.json', { cache: 'no-cache' });
  if (!reponse.ok) throw new Error(`Prix introuvables (${reponse.status})`);
  return reponse.json();
}

function choisirVille(ville) {
  etat.ville = ville;
  memoire.ecrire('ville', ville);
  for (const x of $$('.ville')) x.textContent = destination().nom;
  preparerReglette();
  choisirDatesDeDepart();
  montrerPhoto();
  montrerCalendrier();
  montrerPanneau();
  montrerSeuil();
  montrerCourbe();
}

// Quelqu'un a reçu le lien d'un vol : on ouvre directement ce vol, ou les autres de la même date s'il a disparu.
function ouvrirVolPartage() {
  const recu = lireAdresse(location.hash);
  if (!recu || !etat.donnees.destinations[recu.ville]) return;
  history.replaceState(null, '', location.pathname + location.search);
  $('#direct').checked = false;
  if (recu.ville !== etat.ville) $(`#villes [data-v="${recu.ville}"]`).click();
  const vols = offres(recu.cle);
  if (!vols.length) {
    $('#dates').scrollIntoView();
    return;
  }

  const estLui = (vol) => vol.cle === recu.cle && codeVol(vol.vols) === recu.code;
  const memeRetour = (vol) => !recu.retour || codeVol(retourChoisi(vol)?.vols) === recu.retour;
  const cran = etat.crans.findIndex((vol) => estLui(vol) && memeRetour(vol));
  if (cran >= 0) allerAuCran(cran);
  etat.dates = recu.cle;
  montrerCalendrier();
  const boite = ouvrirVols(recu);
  if (boite === $('#panneau')) $('#dates').scrollIntoView();
  if (vols.some(estLui)) return;
  boite.insertAdjacentHTML(
    'afterbegin',
    `<p class="parti">Le vol qu'on t'a envoyé n'est plus dans la liste. Voici les autres pour ces dates.</p>`,
  );
}

async function demarrer() {
  etat.donnees = await chargerPrix();
  const { destinations, maj, quotas } = etat.donnees;
  $('#villes').innerHTML = Object.entries(destinations)
    .map(([id, ville]) => `<button type="button" data-v="${echapper(id)}">${echapper(ville.nom)}</button>`)
    .join('');
  $('#etat').textContent = [`Dernier scan ${depuis(maj)}.`, texteQuotas(quotas)].join(' ');

  const derniere = memoire.lire('ville');
  segment($('#villes'), derniere in destinations ? derniere : Object.keys(destinations)[0], choisirVille);
  segment($('#tri'), 'remise', montrerAilleurs);
  preparerDuel();
  montrerEtapes();
  preparerRebours();
  setInterval(() => {
    majRebours();
    heureSurPlace();
  }, 1000);

  brancherReglette();
  brancherCalendrier();
  brancherFeuille();
  brancherAchats();
  brancherDetails();
  new ResizeObserver(montrerCourbe).observe($('#histoire').parentElement);
  const ouvrirLien = () => ouvrirDuelPartage() || ouvrirVolPartage();
  ouvrirLien();
  addEventListener('hashchange', ouvrirLien);
}

// Une vieille version du site gardée en mémoire par le navigateur ne sait pas toujours lire les prix récents.
// On va chercher la dernière version, une seule fois par minute pour ne jamais tourner en boucle.
async function rafraichir() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('rafraichi')) < 60000) return false;
    sessionStorage.setItem('rafraichi', Date.now());
    return (await fetch(location.pathname, { cache: 'reload' })).ok;
  } catch {
    return false;
  }
}

try {
  await demarrer();
} catch (e) {
  console.error(e);
  if (!etat.crans.length) {
    if (await rafraichir()) location.reload();
    else $('#phrase').textContent = 'Impossible de charger les prix. Recharge la page.';
  }
}

// Le globe vient en dernier : s'il ne marche pas, tout le reste est déjà là.
await document.fonts?.ready;
if (etat.donnees) demarrerGlobe();
