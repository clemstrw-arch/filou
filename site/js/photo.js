// La grande photo de la ville, avec l'heure qu'il est là-bas.
import { etat } from './etat.js';
import { lire } from './heures.js';
import { $, $$ } from './page.js';
import { echapper } from './textes.js';

// Photos libres de droits. Une ville sans photo n'affiche pas la section.
const PHOTOS = {
  miami: {
    alt: 'Cabane de sauveteurs violette et orange sur la plage de Miami Beach',
    cadre: '44%', // partie de la photo gardée sur un écran étroit
    fuseau: 'America/New_York',
    auteur: 'Radomianin',
    page: 'https://commons.wikimedia.org/wiki/File:Lifeguard_stand,_Miami_Beach.jpg',
    licence: 'CC BY-SA 4.0',
    texteLicence: 'https://creativecommons.org/licenses/by-sa/4.0/deed.fr',
  },
  'los-angeles': {
    alt: 'Le panneau Hollywood sur sa colline, sous un ciel bleu',
    cadre: '34%',
    fuseau: 'America/Los_Angeles',
    auteur: 'Thomas Wolf, www.foto-tw.de',
    page: 'https://commons.wikimedia.org/wiki/File:Hollywood_Sign.jpg',
    licence: 'CC BY-SA 3.0',
    texteLicence: 'https://creativecommons.org/licenses/by-sa/3.0/deed.fr',
  },
  tokyo: {
    alt: 'Les gratte-ciel de Shinjuku devant le mont Fuji enneigé',
    cadre: '35%',
    fuseau: 'Asia/Tokyo',
    auteur: 'Morio',
    page: 'https://commons.wikimedia.org/wiki/File:Skyscrapers_of_Shinjuku_2009_January.jpg',
    licence: 'CC BY-SA 3.0',
    texteLicence: 'https://creativecommons.org/licenses/by-sa/3.0/deed.fr',
  },
};

function creerImage(ville, { alt, cadre }) {
  const image = new Image();
  image.dataset.v = ville;
  image.alt = alt;
  image.loading = 'lazy';
  image.decoding = 'async';
  image.style.objectPosition = `${cadre} 50%`;
  image.addEventListener('load', () => image.classList.add('prete'));
  image.sizes = 'max(100vw, 117vh)';
  image.srcset = `photos/${ville}-900.webp 900w, photos/${ville}-1800.webp 1800w`;
  image.src = `photos/${ville}-900.webp`;
  return image;
}

const lienExterne = (url, texte) =>
  `<a href="${echapper(url)}" target="_blank" rel="noopener noreferrer">${echapper(texte)}</a>`;

export function montrerPhoto() {
  const photo = PHOTOS[etat.ville];
  $('#photo').hidden = !photo;
  if (!photo) return;
  if (!$(`#vues [data-v="${etat.ville}"]`)) $('#vues').append(creerImage(etat.ville, photo));
  for (const image of $$('#vues img')) {
    const active = image.dataset.v === etat.ville;
    image.classList.toggle('active', active);
    image.setAttribute('aria-hidden', !active);
  }
  $('#credit').innerHTML =
    `Photo : ${lienExterne(photo.page, photo.auteur)}, ${lienExterne(photo.texteLicence, photo.licence)}`;
  heureSurPlace();
}

export function heureSurPlace() {
  const photo = PHOTOS[etat.ville];
  if (photo) $('#la-bas').textContent = lire(Date.now(), photo.fuseau).slice(11);
}
