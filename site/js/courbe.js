// La courbe du prix, jour après jour. Le doigt ou les flèches du clavier montrent chaque valeur.
import { datesDe, enMs, jourAParis } from './dates.js';
import { destination } from './etat.js';
import { $, borner } from './page.js';
import { dateCourte, euros } from './textes.js';

const MARGES = { haut: 26, bas: 32, gauche: 8, droite: 58 };

// Google connaît deux mois de prix pour les meilleures dates. Sinon, on montre ce que Filou a relevé lui-même.
function choisirCourbe() {
  const { historique, suivi, paires } = destination();
  if (!(suivi?.prix.length > 1)) return { titre: 'Le meilleur prix, jour après jour', points: historique };
  const [depart, retour] = datesDe(suivi.cle);
  const titre = `Du ${dateCourte(depart)} au ${dateCourte(retour)} : le prix depuis deux mois`;
  // Filou revérifie ces dates plus souvent que Google n'est interrogé sur leur historique.
  const { prix, vu } = paires[suivi.cle] ?? {};
  const releve = prix && { jour: jourAParis(Date.parse(vu)), prix };
  if (!releve || releve.jour <= suivi.prix.at(-1).jour) return { titre, points: suivi.prix };
  return { titre, points: [...suivi.prix, releve] };
}

export function montrerCourbe() {
  const { seuil } = destination();
  const { titre, points } = choisirCourbe();
  $('#titre-courbe').textContent = titre;
  $('#histoire').hidden = points.length < 2;
  if (points.length < 2) return;

  const boite = $('#courbe');
  const { clientWidth: largeur, clientHeight: hauteur } = boite;
  const droite = largeur - MARGES.droite;
  const bas = hauteur - MARGES.bas;
  const premier = points[0];
  const milieu = points[Math.floor(points.length / 2)];
  const dernier = points.at(-1);

  // Échelle : un peu d'air autour des prix, bornes arrondies à 50 €.
  const prix = [...points.map((p) => p.prix), seuil];
  const min = Math.floor((Math.min(...prix) - 20) / 50) * 50;
  const max = Math.ceil((Math.max(...prix) + 20) / 50) * 50;
  const temps = (jour) => (enMs(jour) - enMs(premier.jour)) / (enMs(dernier.jour) - enMs(premier.jour));
  const x = (p) => MARGES.gauche + temps(p.jour) * (droite - MARGES.gauche);
  const y = (valeur) => MARGES.haut + ((max - valeur) / (max - min)) * (bas - MARGES.haut);

  const pas = max - min > 250 ? 100 : 50;
  const reperes = [];
  for (let p = Math.ceil(min / pas) * pas; p <= max; p += pas) {
    if (Math.abs(y(p) - y(seuil)) > 14) reperes.push(p); // sinon les deux prix se chevauchent
  }
  const repere = (p, classe = '') => `
    <path class="repere ${classe}" d="M${MARGES.gauche} ${y(p)}H${droite}"/>
    <text class="${classe}" x="${largeur}" y="${y(p) + 5}" text-anchor="end">${euros(p)}</text>`;
  const date = (p, ancre) => `<text x="${x(p)}" y="${hauteur - 6}" text-anchor="${ancre}">${dateCourte(p.jour)}</text>`;
  const resume = (p) => `${dateCourte(p.jour)}, ${euros(p.prix)}`;

  boite.innerHTML = `
    <svg role="img" aria-label="Prix du ${resume(premier)}, au ${resume(dernier)}">
      ${reperes.map((p) => repere(p)).join('')}
      ${repere(seuil, 'fort')}
      <text x="${MARGES.gauche}" y="${y(seuil) + 20}">Ton seuil d'alerte</text>
      <path class="ligne" d="M${points.map((p) => `${x(p).toFixed(1)} ${y(p.prix).toFixed(1)}`).join('L')}"/>
      <circle cx="${x(dernier)}" cy="${y(dernier.prix)}" r="6"/>
      ${date(premier, 'start')}${date(milieu, 'middle')}${date(dernier, 'end')}
      <g class="viseur" visibility="hidden"><path d="M0 ${MARGES.haut}V${bas}"/><circle r="6"/></g>
    </svg>
    <div class="bulle" hidden></div>`;
  $('#chiffres').innerHTML = `<table>
    <thead><tr><th>Jour</th><th>Prix</th></tr></thead>
    <tbody>${[...points]
      .reverse()
      .map((p) => `<tr><td>${dateCourte(p.jour)}</td><td>${euros(p.prix)}</td></tr>`)
      .join('')}</tbody>
  </table>`;

  brancherViseur(boite, points, x, y);
}

function brancherViseur(boite, points, x, y) {
  const viseur = boite.querySelector('.viseur');
  const bulle = boite.querySelector('.bulle');
  let vise = points.length - 1;

  const montrer = (i) => {
    vise = borner(i, 0, points.length - 1);
    const point = points[vise];
    const [px, py] = [x(point), y(point.prix)];
    viseur.setAttribute('visibility', 'visible');
    viseur.setAttribute('transform', `translate(${px} 0)`);
    viseur.querySelector('circle').setAttribute('cy', py);
    bulle.hidden = false;
    bulle.innerHTML = `<b>${euros(point.prix)}</b>${dateCourte(point.jour)}`;
    bulle.style.left = `${borner(px - bulle.offsetWidth / 2, 0, boite.clientWidth - bulle.offsetWidth)}px`;
    bulle.style.top = `${py > 110 ? py - 74 : py + 16}px`; // au-dessus du point s'il y a la place
  };
  const cacher = () => {
    viseur.setAttribute('visibility', 'hidden');
    bulle.hidden = true;
  };
  const suivreDoigt = (e) => {
    const doigt = e.clientX - boite.getBoundingClientRect().left;
    const loin = (p) => Math.abs(x(p) - doigt);
    montrer(points.reduce((proche, p, i) => (loin(p) < loin(points[proche]) ? i : proche), 0));
  };

  // La courbe est redessinée à chaque changement de taille : "on..." remplace l'ancien réglage au lieu de s'ajouter.
  boite.onpointerdown = suivreDoigt;
  boite.onpointermove = suivreDoigt;
  boite.onpointerleave = cacher;
  boite.onblur = cacher;
  boite.onkeydown = (e) => {
    const pas = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!pas) return;
    e.preventDefault();
    montrer(vise + pas);
  };
}
