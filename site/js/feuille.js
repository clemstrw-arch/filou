// La feuille qui monte du bas de l'écran sur téléphone. Elle se ferme en la tirant vers le bas.
import { $, calme } from './page.js';

const LOIN = 140; // px : au-delà, lâcher la feuille la ferme
const GESTE_RAPIDE = 0.5; // px par milliseconde : un petit geste vif la ferme aussi

const feuille = $('#fiche');

export function ouvrirFeuille() {
  if (!feuille.open) feuille.showModal();
  feuille.scrollTop = 0;
}

export async function fermerFeuille() {
  if (!calme) {
    const { transform } = getComputedStyle(feuille);
    const descente = [{ transform }, { transform: 'translateY(100%)' }];
    await feuille.animate(descente, { duration: 240, easing: 'ease-in' }).finished;
  }
  feuille.close();
  feuille.style.removeProperty('--tire');
}

export function brancherFeuille() {
  const poignee = $('.poignee', feuille);
  let prise = null; // là où le doigt a attrapé la feuille
  $('button', poignee).addEventListener('click', fermerFeuille);
  poignee.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    prise = { y: e.clientY, t: e.timeStamp };
    poignee.setPointerCapture(e.pointerId);
  });
  poignee.addEventListener('pointermove', (e) => {
    if (prise) feuille.style.setProperty('--tire', `${Math.max(0, e.clientY - prise.y)}px`);
  });
  const lacher = (e) => {
    if (!prise) return;
    const distance = e.clientY - prise.y;
    const vitesse = distance / Math.max(1, e.timeStamp - prise.t);
    prise = null;
    if (distance > LOIN || (distance > 30 && vitesse > GESTE_RAPIDE)) fermerFeuille();
    else feuille.style.removeProperty('--tire');
  };
  poignee.addEventListener('pointerup', lacher);
  poignee.addEventListener('pointercancel', lacher);
  feuille.addEventListener('click', (e) => {
    if (e.target === feuille) fermerFeuille(); // un clic à côté
  });
}
