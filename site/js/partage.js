// Envoie un message avec le partage du téléphone, ou le copie si l'appareil ne sait pas partager.
import { $ } from './page.js';

export async function envoyer(texte, page, bouton) {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Filou', text: texte, url: page });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return; // la personne a changé d'avis
    }
  }
  const mot = $('span', bouton);
  const avant = mot.dataset.avant ?? mot.textContent; // un deuxième clic pendant « Copié ! » ne doit pas le garder
  mot.dataset.avant = avant;
  try {
    await navigator.clipboard.writeText(`${texte} ${page}`);
    mot.textContent = 'Copié !';
  } catch {
    mot.textContent = 'Copie impossible';
  }
  bouton.classList.add('reponse'); // le bouton rond n'a pas de texte, sauf pour cette réponse
  setTimeout(() => {
    mot.textContent = avant;
    bouton.classList.remove('reponse');
  }, 2200);
}

export const adressePage = (hash) => new URL(hash, location.href.split('#')[0]).href;
