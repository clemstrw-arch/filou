// Globe dessiné à la main dans un canvas : il montre le trajet réel, à l'échelle du temps.
import { angle, contour, decouper, entre, RAD, vers3d } from './sphere.js';

const HEURES_PAR_SECONDE = 3; // une seconde à l'écran pour trois heures de voyage
const PAUSE = 1.4; // secondes d'arrêt à l'arrivée, avant de repartir
const ROTATION = 1100; // ms pour tourner vers un nouveau trajet
const TOUR = 2 * Math.PI;

const COULEURS = {
  encre: '#3a0d2b',
  terre: '#fff3e0',
  pays: '#ff9dbb',
  parcouru: '#ff3d7f',
  papier: '#fff',
  mer: ['#3fcfc9', '#008a90'],
  halo: 'rgba(255,255,255,.38)',
  ombre: 'rgba(58,13,43,.13)',
};
// L'avion vu de dessus, le nez à droite. Le bouton de la réglette a le même dessin, dans style.css.
const AVION =
  'M19 0q-2-3.4-8-3.6H4L-5-17h-4.5L-5-3.6l-7 .6-3.5-4.5h-3L-16.5 0l-2 7.5h3L-12 3l7 .6L-9.5 17H-5L4 3.6h7Q17 3.4 19 0z';

const accelerer = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// "surTemps" est appelé à chaque image avec les minutes de voyage écoulées.
// Renvoie une fonction qui montre un trajet.
export function creerGlobe(toile, { terre, pays }, { calme, surTemps }) {
  const ctx = toile.getContext('2d');
  const avion = new Path2D(AVION);
  const formes = [
    [COULEURS.terre, terre.map(contour)],
    [COULEURS.pays, [...pays.FR, ...pays.US].map(contour)],
  ];

  // Taille du canvas, rayon du globe et partie visible à l'écran, en pixels.
  let densite = 1; // pixels de l'écran dans un pixel de la page
  let largeur = 0;
  let hauteur = 0;
  let rayon = 0;
  let gauche = 0;
  let droite = 0;

  // Le point au centre du globe. Il glisse de "depuis" à "cible", ou suit le doigt.
  let vue = { lat: 34, lon: -40 };
  let depuis = vue;
  let cible = vue;
  let debutRotation = null; // null : pas de rotation en cours
  let elan = 0;

  let trajet = null;
  let debutTrajet = 0;

  // ---------- Du globe à l'écran ----------
  let r = []; // matrice de rotation, à plat : appelée pour des milliers de points à chaque image
  function orienter() {
    const [cosLon, sinLon] = [Math.cos(vue.lon * RAD), Math.sin(vue.lon * RAD)];
    const [cosLat, sinLat] = [Math.cos(vue.lat * RAD), Math.sin(vue.lat * RAD)];
    r = [cosLon, 0, -sinLon, -sinLat * sinLon, cosLat, -sinLat * cosLon, cosLat * sinLon, sinLat, cosLat * cosLon];
  }
  const tourner = (x, y, z) => [
    r[0] * x + r[1] * y + r[2] * z,
    r[3] * x + r[4] * y + r[5] * z,
    r[6] * x + r[7] * y + r[8] * z,
  ];

  // Position à l'écran d'un point, à une altitude donnée (1 = au sol), et s'il est du côté visible.
  function ecran(point, altitude = 1) {
    const [x, y, z] = tourner(...point);
    return {
      x: largeur / 2 + x * rayon * altitude,
      y: hauteur / 2 - y * rayon * altitude,
      visible: z > 0 || Math.hypot(x, y) * altitude > 1,
    };
  }

  // ---------- La Terre ----------
  function disque(x, y, taille) {
    ctx.beginPath();
    ctx.arc(x, y, taille, 0, TOUR);
  }

  // Relie les morceaux d'un contour en suivant l'horizon : d'une sortie, on va dans le sens des aiguilles
  // jusqu'à l'entrée suivante.
  function remplirContour(morceaux) {
    if (!morceaux.length) return;
    const cx = largeur / 2;
    const cy = hauteur / 2;
    const reste = new Set(morceaux);
    ctx.beginPath();
    while (reste.size) {
      const [premier] = reste;
      let morceau = premier;
      ctx.moveTo(cx + premier.pts[0] * rayon, cy - premier.pts[1] * rayon);
      do {
        const { pts, sortie } = morceau;
        reste.delete(morceau);
        for (let i = 2; i < pts.length; i += 2) ctx.lineTo(cx + pts[i] * rayon, cy - pts[i + 1] * rayon);
        if (sortie === undefined) break;
        const jusqua = (m) => (((sortie - m.entree) % TOUR) + TOUR) % TOUR;
        morceau = [premier, ...reste].reduce((proche, m) => (jusqua(m) < jusqua(proche) ? m : proche));
        ctx.arc(cx, cy, rayon, -sortie, -sortie + jusqua(morceau));
      } while (morceau !== premier);
      ctx.closePath();
    }
    ctx.fill();
  }

  function dessinerTerre() {
    const cx = largeur / 2;
    const cy = hauteur / 2;
    const R = rayon;
    ctx.fillStyle = COULEURS.halo;
    disque(cx, cy, R * 1.035);
    ctx.fill();

    ctx.save();
    disque(cx, cy, R);
    ctx.clip();
    const mer = ctx.createLinearGradient(cx - R * 0.6, cy - R * 0.8, cx + R * 0.6, cy + R * 0.8);
    COULEURS.mer.forEach((couleur, i) => mer.addColorStop(i, couleur));
    ctx.fillStyle = mer;
    ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    for (const [couleur, contours] of formes) {
      ctx.fillStyle = couleur;
      for (const c of contours) remplirContour(decouper(c, tourner));
    }
    // Ombre du côté opposé au soleil : tout le globe, sauf un disque décalé vers la lumière.
    ctx.fillStyle = COULEURS.ombre;
    ctx.beginPath();
    ctx.rect(cx - R, cy - R, 2 * R, 2 * R);
    ctx.moveTo(cx + R * 0.86, cy - R * 0.16);
    ctx.arc(cx - R * 0.16, cy - R * 0.16, R * 1.02, 0, TOUR);
    ctx.fill('evenodd');
    ctx.restore();
  }

  // Dessiner les continents demande beaucoup de calcul : quand le globe ne tourne plus, on garde leur image.
  const photo = document.createElement('canvas');
  let vuePhoto = null;
  let vueAvant = null;
  function montrerTerre() {
    if (vue === vuePhoto) {
      ctx.drawImage(photo, 0, 0, photo.width / densite, photo.height / densite);
      return;
    }
    dessinerTerre();
    if (vue === vueAvant) {
      photo.width = toile.width;
      photo.height = toile.height;
      photo.getContext('2d').drawImage(toile, 0, 0);
      vuePhoto = vue;
    }
    vueAvant = vue;
  }

  // ---------- Le trajet ----------
  // Où est l'avion à la fraction t d'une étape : plus elle est longue, plus il monte haut.
  const survol = (etape, t) => ecran(entre(etape.a, etape.b, t), 1 + etape.haut * Math.sin(Math.PI * t));

  function tracerEtape(etape, jusqua) {
    const n = Math.max(2, Math.ceil(48 * jusqua));
    let leve = true; // le crayon ne touche pas le papier derrière le globe
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = survol(etape, (jusqua * i) / n);
      if (p.visible && leve) ctx.moveTo(p.x, p.y);
      else if (p.visible) ctx.lineTo(p.x, p.y);
      leve = !p.visible;
    }
    ctx.stroke();
  }

  function dessinerAvion(etape, t) {
    const p = survol(etape, t);
    if (!p.visible) return;
    const apres = Math.min(1, t + 0.02);
    const a = survol(etape, apres - 0.02);
    const b = survol(etape, apres);
    const taille = Math.max(0.8, rayon / 260);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    ctx.scale(taille, taille);
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = COULEURS.encre;
    ctx.stroke(avion);
    ctx.fillStyle = COULEURS.papier;
    ctx.fill(avion);
    ctx.restore();
  }

  // "places" : les étiquettes déjà écrites, pour ne pas les recouvrir.
  function dessinerLieu({ point, nom }, i, { length }, places) {
    const p = ecran(point);
    if (!p.visible) return;
    const depart = i === 0;
    const arrivee = i === length - 1;
    const [fond, texte] = depart || arrivee ? [COULEURS.papier, COULEURS.encre] : [COULEURS.encre, COULEURS.papier];

    ctx.fillStyle = COULEURS.papier;
    ctx.strokeStyle = COULEURS.encre;
    ctx.lineWidth = 3;
    disque(p.x, p.y, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = `700 ${Math.max(14, Math.min(17, rayon / 18))}px Figtree, system-ui, sans-serif`;
    const l = ctx.measureText(nom).width + 22;
    const h = 32;
    let decalage = l - 18;
    if (arrivee) decalage = l / 2;
    if (depart) decalage = 18;
    const x = Math.min(droite - l - 8, Math.max(gauche + 8, p.x - decalage)); // jamais coupé par le bord de l'écran
    const [dessus, dessous] = [p.y - h - 13, p.y + 13];
    const libre = (y) => places.every((e) => x > e.x + e.l || e.x > x + l || y > e.y + h || e.y > y + h);
    const y = depart || (!libre(dessous) && libre(dessus)) ? dessus : dessous;
    places.push({ x, y, l });
    ctx.fillStyle = fond;
    ctx.beginPath();
    ctx.roundRect(x, y, l, h, h / 2);
    ctx.fill();
    ctx.fillStyle = texte;
    ctx.textBaseline = 'middle';
    ctx.fillText(nom, x + 11, y + h / 2 + 1);
  }

  // Les minutes de voyage écoulées. La durée est la vraie, escales comprises.
  function minutesEcoulees(maintenant) {
    if (calme) return trajet.minutes * 0.55;
    const cycle = trajet.minutes / 60 / HEURES_PAR_SECONDE + PAUSE;
    const secondes = ((maintenant - debutTrajet) / 1000) % cycle;
    return Math.min(trajet.minutes, secondes * HEURES_PAR_SECONDE * 60);
  }

  function dessinerTrajet(minutes) {
    const { etapes, lieux } = trajet;
    ctx.lineCap = 'round';
    ctx.strokeStyle = COULEURS.encre;
    ctx.lineWidth = 3;
    ctx.setLineDash([0.1, 8]);
    for (const etape of etapes) tracerEtape(etape, 1);

    ctx.setLineDash([]);
    ctx.strokeStyle = COULEURS.parcouru;
    ctx.lineWidth = 4.5;
    let ici = [etapes[0], 0];
    for (const etape of etapes) {
      const t = Math.min(1, (minutes - etape.debut) / etape.duree);
      if (t <= 0) break;
      tracerEtape(etape, t);
      ici = [etape, t];
    }
    const places = [];
    lieux.forEach((lieu, i) => dessinerLieu(lieu, i, lieux, places));
    dessinerAvion(...ici);
  }

  // ---------- L'animation ----------
  function avancerVue(maintenant) {
    if (calme) {
      vue = cible;
    } else if (debutRotation !== null) {
      // Si le globe n'était pas à l'écran pendant la rotation, il arrive directement au bon endroit.
      const t = Math.min(1, (maintenant - debutRotation) / ROTATION);
      const k = accelerer(t);
      vue = { lat: depuis.lat + (cible.lat - depuis.lat) * k, lon: depuis.lon + (cible.lon - depuis.lon) * k };
      if (t === 1) debutRotation = null;
    } else if (Math.abs(elan) > 0.02) {
      vue = { ...vue, lon: vue.lon - elan };
      elan *= 0.94;
    }
    orienter();
  }

  function dessiner(maintenant) {
    avancerVue(maintenant);
    ctx.clearRect(0, 0, largeur, hauteur);
    montrerTerre();
    if (!trajet) return;
    const minutes = minutesEcoulees(maintenant);
    surTemps(minutes);
    dessinerTrajet(minutes);
  }

  let aLEcran = true;
  let demande = 0;
  let derniere = 0;
  function image(maintenant) {
    demande = 0;
    if (!aLEcran || document.hidden) return;
    derniere = maintenant;
    dessiner(maintenant);
    if (!calme) relancer();
  }
  function relancer() {
    demande ||= requestAnimationFrame(image);
  }

  new ResizeObserver(() => {
    densite = Math.min(2, devicePixelRatio || 1);
    const bord = toile.getBoundingClientRect();
    largeur = toile.clientWidth;
    hauteur = toile.clientHeight;
    rayon = Math.min(largeur, hauteur) * 0.47;
    gauche = Math.max(0, -bord.left);
    droite = Math.min(largeur, document.documentElement.clientWidth - bord.left);
    toile.width = largeur * densite;
    toile.height = hauteur * densite;
    ctx.setTransform(densite, 0, 0, densite, 0, 0);
    vuePhoto = null;
    dessiner(derniere);
    relancer();
  }).observe(toile);
  new IntersectionObserver(([entree]) => {
    aLEcran = entree.isIntersecting;
    if (aLEcran) relancer();
  }).observe(toile);
  document.addEventListener('visibilitychange', relancer);

  // Faire tourner du doigt : le glissement vertical reste réservé au défilement de la page.
  let doigt = null;
  toile.addEventListener('pointerdown', (e) => {
    doigt = e.clientX;
    elan = 0;
    debutRotation = null;
    toile.setPointerCapture(e.pointerId);
  });
  toile.addEventListener('pointermove', (e) => {
    if (doigt === null) return;
    elan = (e.clientX - doigt) / rayon / RAD;
    doigt = e.clientX;
    vue = { ...vue, lon: vue.lon - elan };
    cible = vue;
    relancer();
  });
  const lacher = () => {
    doigt = null;
    if (calme) elan = 0;
  };
  toile.addEventListener('pointerup', lacher);
  toile.addEventListener('pointercancel', lacher);

  // lieux : [{ lat, lon, nom }], etapes : [{ debut, duree }] en minutes depuis le premier départ.
  return function montrer({ lieux, etapes, minutes }) {
    const points = lieux.map(({ lat, lon }) => vers3d(lat, lon));
    trajet = {
      minutes,
      lieux: lieux.map(({ nom }, i) => ({ nom, point: points[i] })),
      etapes: etapes.map((etape, i) => {
        const [a, b] = [points[i], points[i + 1]];
        return { ...etape, a, b, haut: 0.02 + angle(a, b) * 0.11 };
      }),
    };
    const [x, y, z] = entre(points[0], points.at(-1), 0.5);
    const lon = Math.atan2(x, z) / RAD;
    const lat = Math.asin(y) / RAD;
    const auPlusCourt = ((((lon - vue.lon) % 360) + 540) % 360) - 180;
    depuis = vue;
    // Sur un petit écran, le trajet est placé plus haut pour rester visible sans défiler.
    cible = { lat: lat * (largeur < 560 ? 0.3 : 0.72), lon: vue.lon + auPlusCourt };
    elan = 0;
    debutRotation = debutTrajet = performance.now();
    relancer();
  };
}
