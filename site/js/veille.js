// "Filou garde l'œil ouvert" : prix habituel, seuil d'alerte et prochain scan.
import { ajouter } from './dates.js';
import { datesIdeales, destination, etat, offres, volAffiche } from './etat.js';
import { $ } from './page.js';
import { depuis, echapper, euros } from './textes.js';

const SCANS = ['05:23', '16:23']; // heures UTC, comme dans .github/workflows/filou.yml
const MARGE = 90; // € autour des prix, pour que rien ne touche le bord de la jauge

// Le prix affiché, comparé à ce que Google voit d'habitude.
export function jauge() {
  const { prix, habituel } = volAffiche();
  const { paires } = destination();
  const connu = habituel ?? paires[datesIdeales()]?.habituel ?? Object.values(paires).find((p) => p.habituel)?.habituel;
  $('#jauge').hidden = !connu;
  if (!connu) return;

  const [bas, haut] = connu;
  const debut = Math.min(prix, bas) - MARGE;
  const fin = Math.max(prix, haut) + MARGE;
  const x = (p) => ((p - debut) / (fin - debut)) * 100;
  let titre = 'Dans les prix habituels';
  if (prix < bas) titre = `${euros(bas - prix)} sous le prix habituel`;
  if (prix > haut) titre = `${euros(prix - haut)} au-dessus du prix habituel`;
  $('#jauge').innerHTML = `<h3>${titre}</h3>
    <div class="echelle">
      <div class="zone" style="left:${x(bas)}%;width:${x(haut) - x(bas)}%"></div>
      <span class="haut" style="left:${x(prix)}%">${euros(prix)}</span>
      <i class="ici" style="left:${x(prix)}%"></i>
      <span class="bas" style="left:${x(bas)}%">${euros(bas)}</span>
      <span class="bas" style="left:${x(haut)}%">${euros(haut)}</span>
    </div>
    <p class="note">En rose, ce que Google voit d'habitude sur ce trajet.</p>`;
}

export function montrerSeuil() {
  const { nom, seuil, paires } = destination();
  const min = Math.min(...Object.keys(paires).map((cle) => offres(cle)[0]?.prix ?? Infinity));
  let suite = '';
  if (min < seuil) suite = `C'est le cas : un vol est à ${euros(min)}.`;
  else if (Number.isFinite(min)) suite = `Le moins cher est encore ${euros(min - seuil)} au-dessus.`;
  $('#alerte').innerHTML = `
    <div>Message Discord si ${echapper(nom)} passe sous <strong>${euros(seuil)}</strong></div>
    <p>${suite}</p>`;
}

export function preparerRebours() {
  $('#rebours').innerHTML = `
    <div>Prochain scan dans environ <strong></strong></div>
    <p>Le dernier est passé ${depuis(etat.donnees.maj)}.</p>`;
  majRebours();
}

export function majRebours() {
  const maintenant = Date.now();
  const jour = new Date(maintenant).toISOString().slice(0, 10);
  const prochain = [jour, ajouter(jour, 1)]
    .flatMap((j) => SCANS.map((heure) => Date.parse(`${j}T${heure}Z`)))
    .find((t) => t > maintenant);
  const secondes = Math.floor((prochain - maintenant) / 1000);
  const deux = (n) => String(n).padStart(2, '0');
  $('#rebours strong').textContent =
    `${Math.floor(secondes / 3600)}:${deux(Math.floor(secondes / 60) % 60)}:${deux(secondes % 60)}`;
}
