// Acheter un vol ou l'envoyer à quelqu'un : nombre de voyageurs, lien vers l'offre, partage.
import { avis } from './avis.js';
import { datesDe } from './dates.js';
import { destination, etat, toutesLesOffres, volAffiche } from './etat.js';
import { parOu } from './lieux.js';
import { adresseVol, lienOffre } from './offre.js';
import { $, $$, borner, memoire } from './page.js';
import { duree, euros, periode } from './textes.js';

const VOYAGEURS_MAX = 9; // la limite de Google Flights

const volDuBloc = new WeakMap(); // le vol vendu par chaque bloc d'achat
let voyageurs = borner(Number(memoire.lire('voyageurs')) || 1, 1, VOYAGEURS_MAX);

function lienVers(vol) {
  const connues = toutesLesOffres();
  const aeroports = (sens) => [...new Set(connues.map((o) => o[sens]))].sort();
  const [depart, retour] = datesDe(vol.cle);
  const recherche = { depart, retour, departs: aeroports('de'), arrivees: aeroports('vers') };
  return lienOffre({ vols: vol.vols, ...recherche, voyageurs }, vol.lien);
}

export function creerAchat(vol) {
  const { titre, raison } = avis(vol);
  const bloc = document.createElement('div');
  bloc.className = 'achat';
  bloc.innerHTML = `
    <div class="qui" role="group" aria-label="Nombre de voyageurs">
      <button type="button" data-pas="-1" aria-label="Un voyageur de moins">–</button>
      <p aria-live="polite"></p>
      <button type="button" data-pas="1" aria-label="Un voyageur de plus">+</button>
    </div>
    <p class="total"></p>
    <p class="avis"><b>${titre}.</b> ${raison}</p>
    <div class="deux-boutons">
      <a class="bouton" target="_blank" rel="noopener noreferrer">Voir l'offre</a>
      <button type="button" class="bouton clair partage"><svg aria-hidden="true"><use href="#envoi"/></svg><span>Envoyer</span></button>
    </div>`;
  volDuBloc.set(bloc, vol);
  remplir(bloc);
  return bloc;
}

function remplir(bloc) {
  const vol = volDuBloc.get(bloc);
  bloc.querySelector('.qui p').textContent = `${voyageurs} voyageur${voyageurs > 1 ? 's' : ''}`;
  bloc.querySelector('[data-pas="-1"]').disabled = voyageurs === 1;
  bloc.querySelector('[data-pas="1"]').disabled = voyageurs === VOYAGEURS_MAX;
  bloc.querySelector('.total').innerHTML =
    voyageurs > 1
      ? `<b>${euros(vol.prix * voyageurs)}</b> s'il reste ${voyageurs} places à ce prix. Le lien le vérifie.`
      : '';
  relier(bloc.querySelector('a'), vol);
}

function relier(bouton, vol) {
  const lien = vol && lienVers(vol);
  bouton.hidden = !lien;
  if (lien) bouton.href = lien;
}

// Les deux boutons du haut de la page suivent la réglette.
export function majBoutonsDuHaut() {
  relier($('#reserver'), volAffiche());
  $('#envoyer').hidden = !volAffiche();
}

function changerVoyageurs(pas) {
  voyageurs = borner(voyageurs + pas, 1, VOYAGEURS_MAX);
  memoire.ecrire('voyageurs', voyageurs);
  $$('.achat').forEach(remplir);
  majBoutonsDuHaut();
}

async function partager(vol, bouton) {
  const page = new URL(adresseVol(etat.ville, vol.cle, vol.vols), location.href.split('#')[0]).href;
  const offre = lienVers(vol);
  const trajet = parOu(vol);
  const texte = [
    `Paris → ${destination().nom} à ${euros(vol.prix)} aller-retour. ${periode(vol.cle)}. ` +
      `${vol.compagnie}, ${trajet[0].toLowerCase()}${trajet.slice(1)}, ${duree(vol.duree)}.`,
    offre && `L'offre : ${offre}`,
    'Tous les détails :',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (navigator.share) {
    try {
      await navigator.share({ title: 'Filou', text: texte, url: page });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return; // la personne a changé d'avis
    }
  }
  // Pas de partage sur cet appareil : on copie le message.
  const mot = bouton.querySelector('span');
  try {
    await navigator.clipboard.writeText(`${texte} ${page}`);
    mot.textContent = 'Copié !';
  } catch {
    mot.textContent = 'Copie impossible';
  }
  bouton.classList.add('reponse'); // le bouton rond n'a pas de texte, sauf pour cette réponse
  setTimeout(() => {
    mot.textContent = 'Envoyer';
    bouton.classList.remove('reponse');
  }, 2200);
}

export function brancherAchats() {
  document.addEventListener('click', (e) => {
    const compteur = e.target.closest('.achat [data-pas]');
    if (compteur) changerVoyageurs(Number(compteur.dataset.pas));
    const envoi = e.target.closest('.partage');
    if (envoi) partager(volDuBloc.get(envoi.closest('.achat')) ?? volAffiche(), envoi);
  });
}
