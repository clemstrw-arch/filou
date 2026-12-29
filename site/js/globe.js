// Globe dessiné à la main dans un canvas : il montre le trajet réel, à l'échelle du temps.
const RAD = Math.PI / 180;
export const HEURES_PAR_SECONDE = 3;
const C = { encre: '#3a0d2b', terre: '#fff3e0', pays: '#ff9dbb', vif: '#ff3d7f', papier: '#fff' };

const vers3d = (lat, lon) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
// Point à la fraction t du chemin le plus court entre a et b.
const entre = (a, b, t) => {
  const w = angle(a, b);
  if (w < 1e-6) return a;
  const k1 = Math.sin((1 - t) * w) / Math.sin(w); const k2 = Math.sin(t * w) / Math.sin(w);
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
};
const doux = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// Coupe les longs bords pour qu'ils suivent la courbure, et range chaque contour dans le sens des aiguilles d'une montre.
export function contour(plat) {
  const pts = [];
  const n = plat.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = vers3d(plat[2 * i + 1] / 10, plat[2 * i] / 10); const b = vers3d(plat[2 * j + 1] / 10, plat[2 * j] / 10);
    const pas = Math.max(1, Math.ceil(angle(a, b) / (4 * RAD)));
    for (let k = 0; k < pas; k++) pts.push(entre(a, b, k / pas));
  }
  const aire = [0, 0, 0]; const centre = [0, 0, 0];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    aire[0] += p[1] * q[2] - p[2] * q[1]; aire[1] += p[2] * q[0] - p[0] * q[2]; aire[2] += p[0] * q[1] - p[1] * q[0];
    for (let k = 0; k < 3; k++) centre[k] += p[k];
  });
  if (aire[0] * centre[0] + aire[1] * centre[1] + aire[2] * centre[2] > 0) pts.reverse();
  return Float32Array.from(pts.flat());
}

// Coupe un contour à l'horizon. Renvoie les morceaux visibles : { pts: [x, y, ...], entree, sortie },
// avec les angles où le contour apparaît et disparaît. Sans angles, il est visible en entier.
export function decouper(pts, tourner) {
  const n = pts.length / 3;
  const t = Array.from({ length: n }, (_, i) => tourner(pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]));
  const cache = t.findIndex((p) => p[2] <= 0);
  if (cache < 0) return [{ pts: t.flatMap(([x, y]) => [x, y]) }];
  const morceaux = [];
  let m = null;
  for (let k = 0; k < n; k++) {
    const a = t[(cache + k) % n]; const b = t[(cache + k + 1) % n];
    if ((a[2] > 0) !== (b[2] > 0)) {
      const r = a[2] / (a[2] - b[2]);
      const bord = Math.atan2(a[1] + (b[1] - a[1]) * r, a[0] + (b[0] - a[0]) * r);
      if (b[2] > 0) m = { pts: [Math.cos(bord), Math.sin(bord)], entree: bord };
      else { m.pts.push(Math.cos(bord), Math.sin(bord)); m.sortie = bord; morceaux.push(m); m = null; }
    }
    if (m && b[2] > 0) m.pts.push(b[0], b[1]);
  }
  return morceaux;
}

export function creerGlobe(toile, { terre, pays }, { calme, surTemps }) {
  const ctx = toile.getContext('2d');
  const formes = [[C.terre, terre.map(contour)], [C.pays, [...pays.FR, ...pays.US].map(contour)]];
  let L = 0; let H = 0; let R = 0;
  let gauche = 0; let droite = 0; // partie du canvas visible à l'écran
  let vue = { lat: 34, lon: -40 }; let depuis = vue; let cible = vue; let debut = -1e9;
  let trajet = null; let depart = 0; let elan = 0; let visible = true; let boucle = 0; let dernier = 0;

  let m = [];
  const orienter = () => {
    const a = vue.lon * RAD; const b = vue.lat * RAD;
    m = [Math.cos(a), 0, -Math.sin(a), -Math.sin(b) * Math.sin(a), Math.cos(b), -Math.sin(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)];
  };
  const tourner = (x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
  const ecran = (p, r = 1) => {
    const [x, y, z] = tourner(...p);
    return { x: L / 2 + x * R * r, y: H / 2 - y * R * r, vu: z > 0 || Math.hypot(x, y) * r > 1 };
  };

  // Relie les morceaux en suivant l'horizon : d'une sortie, on va dans le sens des aiguilles jusqu'à l'entrée suivante.
  function terre2d(morceaux, cx, cy) {
    if (!morceaux.length) return;
    const reste = new Set(morceaux);
    const TOUR = 2 * Math.PI;
    ctx.beginPath();
    while (reste.size) {
      const [premier] = reste;
      let m = premier;
      ctx.moveTo(cx + m.pts[0] * R, cy - m.pts[1] * R);
      do {
        reste.delete(m);
        for (let i = 2; i < m.pts.length; i += 2) ctx.lineTo(cx + m.pts[i] * R, cy - m.pts[i + 1] * R);
        if (m.sortie === undefined) break;
        const { sortie } = m;
        const chemin = (x) => (((sortie - x.entree) % TOUR) + TOUR) % TOUR;
        m = [premier, ...reste].reduce((p, x) => (chemin(x) < chemin(p) ? x : p));
        ctx.arc(cx, cy, R, -sortie, -sortie + chemin(m));
      } while (m !== premier);
      ctx.closePath();
    }
    ctx.fill();
  }

  function sphere() {
    const cx = L / 2; const cy = H / 2;
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    ctx.beginPath(); ctx.arc(cx, cy, R + R * 0.035, 0, 7); ctx.fill();
    const mer = ctx.createLinearGradient(cx - R * 0.6, cy - R * 0.8, cx + R * 0.6, cy + R * 0.8);
    mer.addColorStop(0, '#3fcfc9'); mer.addColorStop(1, '#008a90');
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
    ctx.fillStyle = mer; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    for (const [couleur, liste] of formes) {
      ctx.fillStyle = couleur;
      for (const pts of liste) terre2d(decouper(pts, tourner), cx, cy);
    }
    // Ombre du côté opposé au soleil.
    ctx.fillStyle = 'rgba(58,13,43,.13)';
    ctx.beginPath(); ctx.rect(cx - R, cy - R, 2 * R, 2 * R);
    ctx.moveTo(cx + R * 0.86, cy - R * 0.16); ctx.arc(cx - R * 0.16, cy - R * 0.16, R * 1.02, 0, 2 * Math.PI); ctx.fill('evenodd');
    ctx.restore();
  }

  const lever = (e, t) => 1 + e.haut * Math.sin(Math.PI * t);
  const tracer = (e, de, a) => {
    const n = Math.max(2, Math.ceil(48 * (a - de)));
    let leve = true;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const t = de + ((a - de) * i) / n; const p = ecran(entre(e.a, e.b, t), lever(e, t));
      if (!p.vu) { leve = true; continue; }
      if (leve) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      leve = false;
    }
    ctx.stroke();
  };

  function avion(e, t) {
    const p = ecran(entre(e.a, e.b, t), lever(e, t));
    if (!p.vu) return;
    const t2 = Math.min(1, t + 0.02); const t1 = t2 - 0.02;
    const q = ecran(entre(e.a, e.b, t2), lever(e, t2)); const o = ecran(entre(e.a, e.b, t1), lever(e, t1));
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(q.y - o.y, q.x - o.x));
    const s = Math.max(0.8, R / 260); ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(19, 0); ctx.quadraticCurveTo(17, -3.4, 11, -3.6); ctx.lineTo(4, -3.6); ctx.lineTo(-5, -17); ctx.lineTo(-9.5, -17); ctx.lineTo(-5, -3.6);
    ctx.lineTo(-12, -3); ctx.lineTo(-15.5, -7.5); ctx.lineTo(-18.5, -7.5); ctx.lineTo(-16.5, 0);
    ctx.lineTo(-18.5, 7.5); ctx.lineTo(-15.5, 7.5); ctx.lineTo(-12, 3); ctx.lineTo(-5, 3.6); ctx.lineTo(-9.5, 17); ctx.lineTo(-5, 17); ctx.lineTo(4, 3.6); ctx.lineTo(11, 3.6);
    ctx.quadraticCurveTo(17, 3.4, 19, 0); ctx.closePath();
    ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = C.encre; ctx.stroke();
    ctx.fillStyle = C.papier; ctx.fill();
    ctx.restore();
  }

  function etiquette(lieu, i, n) {
    const p = ecran(lieu.p);
    if (!p.vu) return;
    ctx.fillStyle = C.papier; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = `700 ${Math.max(14, Math.min(17, R / 18))}px Figtree, system-ui, sans-serif`;
    const larg = ctx.measureText(lieu.nom).width + 22; const haut = 32;
    const dessus = i === 0;
    const x = Math.min(droite - larg - 8, Math.max(gauche + 8, p.x - (i === 0 ? 18 : i === n - 1 ? larg / 2 : larg - 18)));
    const y = dessus ? p.y - haut - 13 : p.y + 13;
    ctx.fillStyle = i > 0 && i < n - 1 ? C.encre : C.papier;
    ctx.beginPath(); ctx.roundRect(x, y, larg, haut, 16); ctx.fill();
    ctx.fillStyle = i > 0 && i < n - 1 ? C.papier : C.encre;
    ctx.textBaseline = 'middle'; ctx.fillText(lieu.nom, x + 11, y + haut / 2 + 1);
  }

  function dessiner(t) {
    if (calme) vue = cible;
    else if (t - debut < 1100) {
      const k = doux((t - debut) / 1100);
      vue = { lat: depuis.lat + (cible.lat - depuis.lat) * k, lon: depuis.lon + (cible.lon - depuis.lon) * k };
    } else if (Math.abs(elan) > 0.02) { vue = { ...vue, lon: vue.lon - elan }; elan *= 0.94; }
    orienter();
    ctx.clearRect(0, 0, L, H);
    sphere();
    if (!trajet) return;
    // Où en est le voyage : la durée affichée est la vraie, escale comprise.
    const pause = 1.4;
    const cycle = trajet.minutes / 60 / HEURES_PAR_SECONDE + pause;
    const ecoule = calme ? trajet.minutes * 0.55 : Math.min(trajet.minutes, (((t - depart) / 1000) % cycle) * HEURES_PAR_SECONDE * 60);
    surTemps(ecoule);
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.setLineDash([0.1, 8]);
    for (const e of trajet.etapes) tracer(e, 0, 1);
    ctx.setLineDash([]); ctx.strokeStyle = C.vif; ctx.lineWidth = 4.5;
    let ici = null;
    for (const e of trajet.etapes) {
      const k = Math.min(1, Math.max(0, (ecoule - e.debut) / e.duree));
      if (k > 0) tracer(e, 0, k);
      if (k > 0 || !ici) ici = [e, k];
    }
    trajet.lieux.forEach((l, i) => etiquette(l, i, trajet.lieux.length));
    avion(...ici);
  }

  const image = (t) => {
    boucle = 0;
    if (!visible || document.hidden) return;
    dernier = t; dessiner(t);
    if (!calme) boucle = requestAnimationFrame(image);
  };
  const relancer = () => { if (!boucle) boucle = requestAnimationFrame(image); };

  new ResizeObserver(() => {
    const d = Math.min(2, devicePixelRatio || 1);
    L = toile.clientWidth; H = toile.clientHeight; R = Math.min(L, H) * 0.47;
    const bord = toile.getBoundingClientRect();
    gauche = Math.max(0, -bord.left); droite = Math.min(L, document.documentElement.clientWidth - bord.left);
    toile.width = L * d; toile.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    dessiner(dernier); relancer();
  }).observe(toile);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) relancer(); }).observe(toile);
  document.addEventListener('visibilitychange', relancer);

  // Faire tourner du doigt : le glissement vertical reste réservé au défilement de la page.
  let doigt = null;
  toile.addEventListener('pointerdown', (e) => { doigt = e.clientX; elan = 0; debut = -1e9; toile.setPointerCapture(e.pointerId); });
  toile.addEventListener('pointermove', (e) => {
    if (doigt === null) return;
    elan = ((e.clientX - doigt) / R) * 57; doigt = e.clientX;
    vue = { ...vue, lon: vue.lon - elan }; cible = vue; relancer();
  });
  for (const fin of ['pointerup', 'pointercancel']) toile.addEventListener(fin, () => { doigt = null; if (calme) elan = 0; });

  // lieux : [{ lat, lon, nom }], etapes : [{ debut, duree }] en minutes depuis le premier départ.
  return function aller({ lieux, etapes, minutes }) {
    const pts = lieux.map((l) => ({ ...l, p: vers3d(l.lat, l.lon) }));
    trajet = {
      lieux: pts, minutes,
      etapes: etapes.map((e, i) => { const a = pts[i].p; const b = pts[i + 1].p; return { ...e, a, b, haut: 0.02 + angle(a, b) * 0.11 }; }),
    };
    const [x, y, z] = entre(pts[0].p, pts.at(-1).p, 0.5);
    const lon = Math.atan2(x, z) / RAD;
    depuis = vue; elan = 0;
    // Sur un petit écran, le trajet est placé plus haut pour rester visible sans défiler.
    cible = { lat: (Math.asin(y) / RAD) * (L < 560 ? 0.3 : 0.72), lon: vue.lon + ((((lon - vue.lon) % 360) + 540) % 360) - 180 };
    debut = depart = performance.now();
    relancer();
  };
}
