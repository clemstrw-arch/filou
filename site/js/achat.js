// Acheter un vol ou l'envoyer à quelqu'un : prix pour tous, lien vers l'offre, partage.
import { datesDe } from './dates.js';
import { mettreAuDuel } from './duel.js';
import { destination, etat, toutesLesOffres, volAffiche } from './etat.js';
import { parOu } from './lieux.js';
import { adresseVol, lienOffre } from './offre.js';
import { $, $$, borner, memoire } from './page.js';
import { adressePage, envoyer } from './partage.js';
import { alerteRetour, retourChoisi, texteTrajets } from './retour.js';
import { echapper, euros, periode } from './textes.js';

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
  const attention = alerteRetour(vol);
  const bloc = document.createElement('div');
  bloc.className = 'achat';
  bloc.innerHTML = `
    <div class="total">
      <p aria-live="polite"><strong></strong> <span></span></p>
      <div class="qui" role="group" aria-label="Nombre de voyageurs">
        <button type="button" data-pas="-1" aria-label="Un voyageur de moins">–</button>
        <button type="button" data-pas="1" aria-label="Un voyageur de plus">+</button>
      </div>
    </div>
    ${attention && `<p class="attention">${echapper(attention)}</p>`}
    <div class="deux-boutons">
      <a class="bouton" target="_blank" rel="noopener noreferrer">Voir l'offre</a>
      <button type="button" class="bouton clair partage"><svg aria-hidden="true"><use href="#envoi"/></svg><span>Envoyer</span></button>
    </div>
    <button type="button" class="bouton clair au-duel">Comparer dans le duel</button>
    <p class="note">Google Flights s'ouvre avec cet aller déjà choisi. Il te reste à prendre le retour.</p>`;
  volDuBloc.set(bloc, vol);
  remplir(bloc);
  return bloc;
}

function remplir(bloc) {
  const vol = volDuBloc.get(bloc);
  $('.total strong', bloc).textContent = euros(vol.prix * voyageurs);
  $('.total span', bloc).textContent =
    voyageurs > 1 ? `pour ${voyageurs} voyageurs, s'il reste ${voyageurs} places` : 'pour 1 voyageur, aller-retour';
  $('[data-pas="-1"]', bloc).disabled = voyageurs === 1;
  $('[data-pas="1"]', bloc).disabled = voyageurs === VOYAGEURS_MAX;
  relier($('a', bloc), vol);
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

function partager(vol, bouton) {
  const page = adressePage(adresseVol(etat.ville, vol.cle, vol.vols, retourChoisi(vol)?.vols));
  const offre = lienVers(vol);
  const trajet = parOu(vol);
  const texte = [
    `Paris → ${destination().nom} à ${euros(vol.prix)} aller-retour. ${periode(vol.cle)}. ` +
      `${vol.compagnie}, ${trajet[0].toLowerCase()}${trajet.slice(1)}. ${texteTrajets(vol)}.`,
    offre && `L'offre : ${offre}`,
    'Tous les détails :',
  ]
    .filter(Boolean)
    .join('\n\n');

  envoyer(texte, page, bouton);
}

export function brancherAchats() {
  document.addEventListener('click', (e) => {
    const compteur = e.target.closest('.achat [data-pas]');
    if (compteur) changerVoyageurs(Number(compteur.dataset.pas));
    const duel = e.target.closest('.au-duel');
    if (duel) mettreAuDuel(etat.ville, volDuBloc.get(duel.closest('.achat')));
    const envoi = e.target.closest('.achat .partage, #envoyer');
    if (envoi) partager(volDuBloc.get(envoi.closest('.achat')) ?? volAffiche(), envoi);
  });
}
