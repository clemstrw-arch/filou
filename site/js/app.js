// Affiche les prix écrits par le scanner dans data/deals.json.
const $ = (s) => document.querySelector(s);
const ech = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const JOUR = 86400000;
const enMs = (d) => Date.parse(d + 'T00:00:00Z');
const plus = (d, n) => new Date(enMs(d) + n * JOUR).toISOString().slice(0, 10);
const f = (options) => { const x = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options }); return (d) => x.format(enMs(d)); };
const long = f({ weekday: 'long', day: 'numeric', month: 'long' });
const court = f({ weekday: 'short', day: 'numeric', month: 'short' });
const mini = f({ weekday: 'short', day: 'numeric' });
const jourMois = f({ day: 'numeric', month: 'short' });
const euros = (n) => `${Math.round(n)} €`;
const duree = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : null);
const escales = (n) => (n == null ? '' : n === 0 ? 'Direct' : n === 1 ? '1 escale' : `${n} escales`);
const depuis = (iso) => {
  const h = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 3600000));
  if (h < 1) return "il y a moins d'une heure";
  if (h < 48) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} jours`;
};
const lien = (url, texte) => (/^https:\/\/www\.google\.com\//.test(url ?? '')
  ? `<a class="bouton" href="${ech(url)}" target="_blank" rel="noopener noreferrer">${texte}</a>` : '');

let donnees;
let ville; // identifiant de la destination affichée
let choisie = null;
let tri = 'remise';

const dest = () => donnees.destinations[ville];
const sejour = (v) => v.nuits ?? donnees.reglages.nuits;

// Le vol à montrer pour une paire de dates, selon le filtre « directs seulement ».
const vol = (cle) => {
  const v = dest().paires[cle];
  if (!v) return undefined;
  if (!$('#direct').checked) return v.prix == null ? null : v;
  return v.direct ? { ...v, ...v.direct } : null;
};
const meilleure = () => Object.keys(dest().paires)
  .map((cle) => ({ cle, v: vol(cle) })).filter((x) => x.v)
  .sort((a, b) => a.v.prix - b.v.prix)[0];

function billet() {
  const m = meilleure();
  if (!m) {
    $('#meilleur').innerHTML = `<p class="attente">${$('#direct').checked ? 'Aucun vol direct trouvé pour le moment.' : "Pas encore de prix. Ils arrivent au prochain scan."}</p>`;
    return;
  }
  const [d, r] = m.cle.split('_');
  // Le direct le moins cher, même s'il est à d'autres dates.
  const direct = Object.entries(dest().paires).filter(([, v]) => v.direct)
    .map(([cle, v]) => ({ cle, ...v.direct })).sort((a, b) => a.prix - b.prix)[0];
  $('#meilleur').innerHTML = `
    <div class="ligne"><p class="prix">${euros(m.v.prix)}</p><span>aller-retour par personne</span></div>
    <strong>${ech(court(d))} au ${ech(court(r))}</strong>
    ${m.v.escales !== 0 && direct ? `<p class="option"><b>${euros(direct.prix)} en direct</b> ${ech(direct.compagnie)}, du ${ech(jourMois(direct.cle.slice(0, 10)))} au ${ech(jourMois(direct.cle.slice(11)))}</p>` : ''}
    <div class="bas"><p>${ech([escales(m.v.escales), duree(m.v.duree), m.v.compagnie].filter(Boolean).join(', '))}<br>Vu ${depuis(m.v.vu)}</p>${lien(m.v.lien, 'Voir les vols')}</div>`;
}

// Place les encoches du billet sur la ligne pointillée, dont la hauteur dépend du texte.
function encoches() {
  const bas = $('#meilleur .bas');
  if (bas) $('#meilleur').style.setProperty('--trou', `${$('#meilleur').clientHeight - bas.offsetTop - 1}px`);
}

function calendrier() {
  const { fenetre, ideal } = donnees.reglages;
  const { seuil } = dest();
  const nuits = sejour(dest());
  const departs = [];
  for (let d = fenetre.debut; plus(d, nuits.min) <= fenetre.fin; d = plus(d, 1)) departs.push(d);
  const colonnes = Array.from({ length: nuits.max - nuits.min + 1 }, (_, i) => nuits.min + i);
  const prix = Object.keys(dest().paires).map(vol).filter(Boolean).map((v) => v.prix).filter((p) => p >= seuil);
  const bas = Math.min(...prix);
  const haut = Math.max(...prix);
  const classe = (p) => (p < seuil ? 'alerte' : `c${haut === bas ? 3 : 5 - Math.min(4, Math.floor(((p - bas) / (haut - bas)) * 5))}`);
  const cellule = (d, n) => {
    const r = plus(d, n);
    if (r > fenetre.fin) return '<td></td>';
    const cle = `${d}_${r}`;
    const v = vol(cle);
    const estIdeal = d === ideal.depart && r === ideal.retour;
    if (!v) return `<td><span class="rien" title="${v === undefined ? 'Pas encore vérifié' : 'Aucun vol trouvé'}">${v === undefined ? '?' : '–'}</span></td>`;
    return `<td><button type="button" class="${classe(v.prix)}${estIdeal ? ' ideal' : ''}" data-cle="${cle}" aria-pressed="${cle === choisie}" aria-label="${ech(long(d))} au ${ech(long(r))}, ${euros(v.prix)}${estIdeal ? ', tes dates' : ''}">${ech(v.prix)}</button></td>`;
  };
  $('#calendrier').innerHTML = `<caption>Prix aller-retour en euros, selon le départ et le nombre de nuits sur place</caption>
    <thead><tr><th scope="col">Départ</th>${colonnes.map((n) => `<th scope="col">${n}<br>nuits</th>`).join('')}</tr></thead>
    <tbody>${departs.map((d) => `<tr><th scope="row">${ech(mini(d))}</th>${colonnes.map((n) => cellule(d, n)).join('')}</tr>`).join('')}</tbody>`;
  $('#legende').innerHTML = `
    <div><i class="alerte"></i>Sous ${euros(seuil)}, tu reçois une alerte</div>
    ${prix.length ? `<div class="rampe">${euros(bas)}<i class="c5"></i><i class="c4"></i><i class="c3"></i><i class="c2"></i><i class="c1"></i>${euros(haut)}</div>` : ''}
    <div><i class="point"></i>Tes dates</div>
    <div>? Pas encore vérifié</div>${$('#calendrier').textContent.includes('–') ? '<div>– Aucun vol trouvé</div>' : ''}`;
}

function detail() {
  const v = choisie && vol(choisie);
  if (!v) { $('#detail').innerHTML = '<p>Touche un prix du calendrier pour voir le vol.</p>'; return; }
  const [d, r] = choisie.split('_');
  const lignes = [
    ['Trajet', `${v.de} vers ${v.vers}`],
    ['Vol', escales(v.escales)],
    ['Compagnie', v.compagnie],
    ['Durée aller', duree(v.duree)],
    ['Décollage', v.heure],
    ['Prix habituel', v.habituel ? `${v.habituel[0]} à ${v.habituel[1]} €` : null],
    ['En direct', v.escales !== 0 && v.direct ? `${euros(v.direct.prix)}, ${v.direct.compagnie}` : null],
    ['Vérifié', depuis(v.vu)],
  ].filter(([, x]) => x);
  $('#detail').innerHTML = `<p class="prix">${euros(v.prix)}</p>
    <strong>${ech(court(d))} au ${ech(court(r))}</strong>
    <dl>${lignes.map(([a, b]) => `<dt>${a}</dt><dd>${ech(b)}</dd>`).join('')}</dl>
    ${v.vers === 'FLL' ? '<p style="margin-bottom:18px">FLL est à Fort Lauderdale, au nord de Miami. Compte le trajet en plus.</p>' : ''}
    ${lien(v.lien, 'Voir sur Google Flights')}`;
}

function courbe() {
  const boite = $('#courbe');
  boite.style.height = '';
  boite.tabIndex = 0;
  $('#chiffres').hidden = false;
  const pts = dest().historique;
  if (pts.length < 2) {
    boite.style.height = 'auto';
    boite.removeAttribute('tabindex');
    boite.innerHTML = '<p class="vide">La courbe apparaît après deux jours de relevés.</p>';
    $('#chiffres').hidden = true;
    return;
  }
  const { seuil } = dest();
  const L = boite.clientWidth; const H = boite.clientHeight;
  const m = { h: 26, b: 32, g: 8, d: 58 };
  const vals = [...pts.map((p) => p.prix), seuil];
  const min = Math.floor((Math.min(...vals) - 20) / 50) * 50;
  const max = Math.ceil((Math.max(...vals) + 20) / 50) * 50;
  const t0 = enMs(pts[0].jour); const t1 = enMs(pts.at(-1).jour);
  const x = (j) => m.g + ((enMs(j) - t0) / (t1 - t0)) * (L - m.g - m.d);
  const y = (p) => m.h + ((max - p) / (max - min)) * (H - m.h - m.b);
  const pas = (max - min) / 50 > 5 ? 100 : 50;
  const reperes = []; for (let p = Math.ceil(min / pas) * pas; p <= max; p += pas) if (Math.abs(y(p) - y(seuil)) > 14) reperes.push(p);
  const fin = pts.at(-1);
  const milieu = pts[Math.floor(pts.length / 2)];
  boite.innerHTML = `<svg role="img" aria-label="Meilleur prix du ${ech(jourMois(pts[0].jour))}, ${euros(pts[0].prix)}, au ${ech(jourMois(fin.jour))}, ${euros(fin.prix)}">
    ${reperes.map((p) => `<path d="M${m.g} ${y(p)}H${L - m.d}" stroke="#f3c3d3"/><text x="${L}" y="${y(p) + 5}" text-anchor="end">${euros(p)}</text>`).join('')}
    <path d="M${m.g} ${y(seuil)}H${L - m.d}" stroke="#3a0d2b" stroke-width="1.500"/><text class="fort" x="${L}" y="${y(seuil) + 5}" text-anchor="end">${euros(seuil)}</text>
    <text x="${m.g}" y="${y(seuil) + 20}">Ton seuil d'alerte</text>
    <path d="M${pts.map((p) => `${x(p.jour).toFixed(1)} ${y(p.prix).toFixed(1)}`).join('L')}" fill="none" stroke="#00767c" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(fin.jour)}" cy="${y(fin.prix)}" r="6" fill="#00767c" stroke="#ffe3ec" stroke-width="2"/>
    ${[[pts[0], 'start'], [milieu, 'middle'], [fin, 'end']].map(([p, a]) => `<text x="${x(p.jour)}" y="${H - 6}" text-anchor="${a}">${ech(jourMois(p.jour))}</text>`).join('')}
    <g id="viseur" visibility="hidden"><path d="M0 ${m.h}V${H - m.b}" stroke="#3a0d2b" stroke-opacity=".4"/><circle r="6" fill="#00767c" stroke="#fff" stroke-width="2"/></g></svg>
    <div class="bulle" hidden></div>`;
  const viseur = boite.querySelector('#viseur'); const bulle = boite.querySelector('.bulle');
  let i = pts.length - 1;
  const montrer = (n) => {
    i = Math.max(0, Math.min(pts.length - 1, n));
    const p = pts[i]; const px = x(p.jour);
    viseur.setAttribute('visibility', 'visible');
    viseur.setAttribute('transform', `translate(${px} 0)`);
    viseur.querySelector('circle').setAttribute('cy', y(p.prix));
    bulle.hidden = false;
    bulle.innerHTML = `<b>${euros(p.prix)}</b>${ech(jourMois(p.jour))}`;
    bulle.style.left = `${Math.max(0, Math.min(L - bulle.offsetWidth, px - bulle.offsetWidth / 2))}px`;
    bulle.style.top = `${y(p.prix) > 110 ? y(p.prix) - 74 : y(p.prix) + 16}px`;
  };
  const cacher = () => { viseur.setAttribute('visibility', 'hidden'); bulle.hidden = true; };
  boite.onpointermove = boite.onpointerdown = (e) => {
    const px = e.clientX - boite.getBoundingClientRect().left;
    montrer(pts.reduce((a, p, n) => (Math.abs(x(p.jour) - px) < Math.abs(x(pts[a].jour) - px) ? n : a), 0));
  };
  boite.onpointerleave = boite.onblur = cacher;
  boite.onkeydown = (e) => {
    const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (n) { e.preventDefault(); montrer(i + n); }
  };
  $('#chiffres div').innerHTML = `<table><thead><tr><th>Jour</th><th>Meilleur prix</th></tr></thead><tbody>${[...pts].reverse().map((p) => `<tr><td>${ech(jourMois(p.jour))}</td><td>${euros(p.prix)}</td></tr>`).join('')}</tbody></table>`;
}

// Vue par le hublot, quand Google ne fournit pas de photo.
const CIELS = [['#ff86ac', '#ffd3a8', '#007f86'], ['#74c6c6', '#dff3f2', '#00767c'], ['#ffb35c', '#ffe9c9', '#c2386c'], ['#b0e0de', '#ffd3e1', '#00666c']];
const hublot = (i) => {
  const [c, h, s] = CIELS[i % CIELS.length];
  return `<svg viewBox="0 0 300 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#fff" d="M0 0h300v190H0z"/><path fill="#f3dbe4" d="M0 0h300v14H0zM0 176h300v14H0z"/>
    <rect x="84" y="-26" width="132" height="222" rx="66" fill="#ead0da"/><clipPath id="h${i}"><rect x="96" y="-14" width="108" height="198" rx="54"/></clipPath>
    <g clip-path="url(#h${i})"><path fill="${c}" d="M90-20h120v100H90z"/><path fill="${h}" d="M90 70h120v40H90z"/><circle cx="${128 + (i * 17) % 44}" cy="84" r="20" fill="#ffe04a"/><path fill="${s}" d="M90 104h120v90H90z"/><path fill="#fff" d="M92 60c8-14 24-12 28-2 10-4 18 2 18 10H92zM160 40c6-10 18-8 22-1 8-2 14 2 14 8h-36z"/><path fill="#fff" d="M210 118l-92 40 14 8 78-18z"/><path fill="#ffd3e1" d="M210 134l-78 32 78-10z"/><path fill="#ff4f8b" d="M118 158l-8-16h9l13 12z"/></g></svg>`;
};

function cartes() {
  const liste = [...donnees.ailleurs].sort((a, b) => (tri === 'prix' ? a.prix - b.prix : (b.remise ?? 0) - (a.remise ?? 0)));
  $('.fleches').hidden = !liste.length;
  $('#cartes').innerHTML = liste.length ? liste.map((v, i) => `<article class="carte">
      <div class="vue">${hublot(i)}${/^https:/.test(v.image ?? '') ? `<img src="${ech(v.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}${v.remise ? `<span class="remise">−${ech(v.remise)} %</span>` : ''}</div>
      <div class="corps"><h3>${ech(v.ville)}</h3><p>${ech(v.pays)}</p>
        <p class="prix" style="color:inherit">${euros(v.prix)}${v.prixMoyen ? `<s aria-label="prix moyen ${euros(v.prixMoyen)}">${euros(v.prixMoyen)}</s>` : ''}</p>
        <p>${ech(jourMois(v.depart))} au ${ech(jourMois(v.retour))}<br>${ech([escales(v.escales), `depuis ${v.de}`].filter(Boolean).join(', '))}</p>
        ${lien(v.lien, 'Voir ce vol')}</div></article>`).join('')
    : '<p class="vide">Pas encore de bon plan ailleurs. Une recherche part chaque matin.</p>';
  for (const im of document.querySelectorAll('.vue img')) im.addEventListener('error', () => im.remove());
  $('#cartes').scrollTo({ left: 0 });
  fleches();
}
const fleches = () => {
  const c = $('#cartes');
  const [a, b] = document.querySelectorAll('.fleches button');
  a.disabled = c.scrollLeft < 8;
  b.disabled = c.scrollLeft + c.clientWidth > c.scrollWidth - 8;
};

function etapes() {
  const { fenetre, remiseMin } = donnees.reglages;
  const suivies = Object.values(donnees.destinations);
  const duree = (v) => [...new Set([sejour(v).min, sejour(v).max])].join(' à ') + ' nuits';
  const memeDuree = new Set(suivies.map(duree)).size === 1;
  const liste = (x) => x.length > 1 ? `${x.slice(0, -1).join(', ')} et ${x.at(-1)}` : x[0];
  const icones = [
    '<circle cx="21" cy="21" r="14"/><path d="M32 32l12 12M21 13v16M13 21h16"/>',
    '<path d="M6 40V26M18 40V14M30 40V22M42 40V8"/>',
    '<path d="M10 34c4-4 3-8 3-14a11 11 0 0122 0c0 6-1 10 3 14zM20 41c2 3 6 3 8 0"/>',
  ];
  const textes = [
    ['Je scanne deux fois par jour', `Google Flights, de Paris vers ${liste(suivies.map((v) => memeDuree ? v.nom : `${v.nom} (${duree(v)})`))}, du ${jourMois(fenetre.debut)} au ${jourMois(fenetre.fin)}${memeDuree ? `, pour ${duree(suivies[0])}` : ''}.`],
    ['Je compare les dates', 'Tes dates et les meilleurs prix sont revérifiés tous les deux jours. Les autres dates passent à tour de rôle.'],
    ['Je te préviens', `Un message Discord quand un prix passe sous le seuil : ${liste(suivies.map((v) => `${euros(v.seuil)} pour ${v.nom}`))}. Aussi quand une autre ville perd ${remiseMin} %.`],
  ];
  $('#etapes').innerHTML = textes.map(([t, p], i) => `<li><svg viewBox="0 0 50 50" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icones[i]}</svg><div><h3>${t}</h3><p>${ech(p)}</p></div></li>`).join('');
}

function tout() { billet(); encoches(); calendrier(); detail(); }

// Une vieille version du site gardée en mémoire par le navigateur ne sait pas toujours lire les prix récents.
// On va chercher la dernière version, une seule fois par minute pour ne jamais tourner en boucle.
async function rafraichir() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('rafraichi')) < 60000) return false;
    sessionStorage.setItem('rafraichi', Date.now());
    return (await fetch(location.pathname, { cache: 'reload' })).ok;
  } catch { return false; }
}

function choisirVille(id) {
  ville = id;
  const { depart, retour } = donnees.reglages.ideal;
  choisie = vol(`${depart}_${retour}`) ? `${depart}_${retour}` : meilleure()?.cle ?? null;
  for (const x of document.querySelectorAll('.ville')) x.textContent = dest().nom;
  for (const b of document.querySelectorAll('.villes button')) b.setAttribute('aria-pressed', b.dataset.ville === id);
  tout(); courbe();
}

try {
  const r = await fetch('data/deals.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  donnees = await r.json();
  for (const groupe of document.querySelectorAll('.villes')) {
    groupe.innerHTML = Object.entries(donnees.destinations).map(([id, v]) => `<button type="button" data-ville="${ech(id)}">${ech(v.nom)}</button>`).join('');
    groupe.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      choisirVille(b.dataset.ville);
      try { localStorage.setItem('ville', ville); } catch { /* navigation privée */ }
    });
  }
  let memoire = null;
  try { memoire = localStorage.getItem('ville'); } catch { /* navigation privée */ }
  choisirVille(memoire in donnees.destinations ? memoire : Object.keys(donnees.destinations)[0]);
  cartes(); etapes();
  new ResizeObserver(() => { courbe(); encoches(); }).observe($('#courbe').parentElement);
  new ResizeObserver(encoches).observe($('#meilleur'));
  $('#etat').textContent = `Dernier scan ${depuis(donnees.maj)}.`;

  $('#direct').addEventListener('change', () => { if (choisie && !vol(choisie)) choisie = meilleure()?.cle ?? null; tout(); });
  $('#calendrier').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    choisie = b.dataset.cle;
    for (const x of document.querySelectorAll('#calendrier button')) x.setAttribute('aria-pressed', x === b);
    detail();
    if (innerWidth < 900) $('#detail').scrollIntoView({ block: 'nearest' });
  });
  $('.tri').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    tri = b.dataset.tri;
    for (const x of document.querySelectorAll('.tri button')) x.setAttribute('aria-pressed', x === b);
    cartes();
  });
  const glisser = (s) => $('#cartes').scrollBy({ left: s * Math.max(316, $('#cartes').clientWidth - 316), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  $('.fleches').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) glisser(Number(b.dataset.sens)); });
  $('#cartes').addEventListener('scroll', fleches, { passive: true });
  $('#cartes').addEventListener('keydown', (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); glisser(s); } });
} catch (e) {
  console.error(e);
  if (await rafraichir()) location.reload();
  else $('#meilleur').innerHTML = '<p class="attente">Impossible de charger les prix. Recharge la page.</p>';
}
