// Petits outils pour manipuler la page.
export const $ = (selecteur, dans = document) => dans.querySelector(selecteur);
export const $$ = (selecteur, dans = document) => dans.querySelectorAll(selecteur);

export const borner = (x, min, max) => Math.min(max, Math.max(min, x));

// La personne a demandé moins d'animations dans les réglages de son appareil.
export const calme = matchMedia('(prefers-reduced-motion:reduce)').matches;

// Appelle "dessiner" avec un nombre qui va de 0 à 1 en ralentissant. Renvoie une fonction qui arrête tout.
export function animer(ms, dessiner) {
  if (calme) {
    dessiner(1);
    return () => {};
  }
  const debut = performance.now();
  let image;
  const pas = (maintenant) => {
    const t = borner((maintenant - debut) / ms, 0, 1);
    dessiner(1 - (1 - t) ** 3);
    if (t < 1) image = requestAnimationFrame(pas);
  };
  image = requestAnimationFrame(pas);
  return () => cancelAnimationFrame(image);
}

// Retient un choix d'une visite à l'autre. En navigation privée, le navigateur peut refuser : tant pis.
export const memoire = {
  lire(nom) {
    try {
      return localStorage.getItem(nom);
    } catch {
      return null;
    }
  },
  ecrire(nom, valeur) {
    try {
      localStorage.setItem(nom, valeur);
    } catch {
      /* rien à faire */
    }
  },
};

// Redessine l'intérieur d'une boîte en gardant le focus sur le bouton ou la liste que la personne vient d'utiliser.
export function garderFocus(boite, dessiner) {
  const champs = () => [...$$('button, input, select', boite)];
  const place = champs().indexOf(document.activeElement);
  dessiner();
  if (place >= 0) champs()[place]?.focus({ preventScroll: true });
}

// Une image qui ne charge pas disparaît, au lieu de laisser une icône cassée.
export function retirerImagesCassees(boite) {
  for (const image of $$('img', boite)) image.addEventListener('error', () => image.remove());
}

// Boutons côte à côte : la pastille glisse vers le choix actif.
export function segment(boite, valeur, action) {
  const placerPastille = () => {
    const bouton = $('[aria-pressed=true]', boite);
    if (!bouton) return;
    boite.style.setProperty('--x', `${bouton.offsetLeft}px`);
    boite.style.setProperty('--l', `${bouton.offsetWidth}px`);
  };
  const choisir = (v) => {
    for (const b of $$('button', boite)) b.setAttribute('aria-pressed', b.dataset.v === v);
    placerPastille();
    action(v);
  };
  boite.addEventListener('click', (e) => {
    const bouton = e.target.closest('button');
    if (bouton) choisir(bouton.dataset.v);
  });
  new ResizeObserver(placerPastille).observe(boite);
  choisir(valeur);
}
