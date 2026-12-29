// Affiche les prix écrits par le scanner dans data/deals.json.
import { aeroports, pays, terre } from './monde.js';
import { creerGlobe } from './globe.js';
import { chezToi, instants, lire } from './heures.js';
import { adresseVol, codeVol, lienOffre, lireAdresse } from './offre.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const ech = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const calme = matchMedia('(prefers-reduced-motion:reduce)').matches;
const JOUR = 86400000;
const enMs = (d) => Date.parse(d + 'T00:00:00Z');
const plus = (d, n) => new Date(enMs(d) + n * JOUR).toISOString().slice(0, 10);
const f = (options) => { const x = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options }); return (d) => x.format(enMs(d)); };
const long = f({ weekday: 'long', day: 'numeric', month: 'long' });
const semaine = f({ weekday: 'long', day: 'numeric' });
const mini = f({ weekday: 'short', day: 'numeric' });
const jourMois = f({ day: 'numeric', month: 'short' });
const euros = (n) => `${Math.round(n)}\u00a0€`;
const duree = (m) => (m == null ? '' : `${Math.floor(m / 60)}\u00a0h\u00a0${String(Math.round(m) % 60).padStart(2, '0')}`);
const escales = (n) => (n == null ? '' : n === 0 ? 'Direct' : n === 1 ? '1 escale' : `${n} escales`);
const depuis = (iso) => {
  const h = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 3600000));
  if (h < 1) return "il y a moins d'une heure";
  if (h < 48) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} jours`;
};
const periode = (cle) => { const [d, r] = cle.split('_'); return `Du ${semaine(d)} au ${long(r)}`; };
const nomVille = (id) => aeroports[id]?.[2] ?? id;
const LIEUX = { CDG: 'Paris Charles-de-Gaulle', ORY: 'Paris Orly', LHR: 'Londres Heathrow', LGW: 'Londres Gatwick', JFK: 'New York JFK', EWR: 'New York Newark' };
const google = (u) => (/^https:\/\/www\.google\.com\//.test(u ?? '') ? u : null);

let donnees;
let ville; // identifiant de la destination affichée
let choix = []; // les vols de la réglette, du moins cher au plus rapide
let actif = 0;
let jourChoisi = null;
let globe = null;
let voyageurs = 1;
try { voyageurs = Math.min(9, Math.max(1, Number(localStorage.getItem('voyageurs')) || 1)); } catch { /* navigation privée */ }

const dest = () => donnees.destinations[ville];
const sejour = (v) => v.nuits ?? donnees.reglages.nuits;

// Tous les vols connus d'une date. Les prix relevés avant l'ajout des détails n'ont que l'essentiel.
const offres = (cle) => {
  const v = dest().paires[cle];
  if (!v || v.prix == null) return [];
  const liste = v.options?.length ? v.options : [v, v.escales ? v.direct : null].filter(Boolean);
  return liste.map((o) => ({ ...o, cle, lien: google(v.lien), vu: v.vu, habituel: v.habituel }));
};
const prixDuJour = (cle) => ($('#direct').checked ? offres(cle).find((o) => o.escales === 0) : offres(cle)[0]);

// ---------- La réglette : chaque cran coûte plus cher mais fait gagner du temps ----------
const PRIX_HEURE_MAX = 100; // au-delà, le gain de temps ne vaut plus le coup
const PRIX_HEURE = 20; // sert à choisir le cran de départ
function calculerChoix() {
  const { depart, retour } = donnees.reglages.ideal;
  const loin = ({ cle }) => Math.abs(enMs(cle.slice(0, 10)) - enMs(depart)) + Math.abs(enMs(cle.slice(11)) - enMs(retour));
  const tous = Object.keys(dest().paires).flatMap(offres).filter((o) => o.duree)
    .sort((a, b) => a.prix - b.prix || a.duree - b.duree || loin(a) - loin(b));
  choix = [];
  for (const o of tous) {
    const avant = choix.at(-1);
    const gain = avant ? (avant.duree - o.duree) / 60 : 1;
    if (!avant || (gain >= 0.5 && o.prix - avant.prix <= gain * PRIX_HEURE_MAX)) choix.push(o);
  }
  const cout = (o) => o.prix + (o.duree / 60) * PRIX_HEURE;
  actif = choix.reduce((m, o, i) => (cout(o) < cout(choix[m]) ? i : m), 0);
}
const place = (i) => (choix.length > 1 ? i / (choix.length - 1) : 0);

function reglette() {
  $('#reglage').hidden = choix.length < 2;
  $('#crans').innerHTML = choix.map((_, i) => `<i style="left:${place(i) * 100}%"></i>`).join('');
  $('#durees').innerHTML = choix.map((o, i) => `<span style="left:${place(i) * 100}%">${duree(o.duree)}</span>`).join('');
  $('#curseur').value = place(actif);
}

let compteur = 0;
function afficherPrix(n) {
  cancelAnimationFrame(compteur);
  const boite = $('#prix');
  const de = Number(boite.dataset.n) || n;
  boite.dataset.n = n;
  if (calme || de === n) { boite.textContent = euros(n); return; }
  const t0 = performance.now();
  const pas = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / 420));
    boite.textContent = euros(de + (n - de) * (1 - (1 - k) ** 3));
    if (k < 1) compteur = requestAnimationFrame(pas);
  };
  compteur = requestAnimationFrame(pas);
}

function montrerVol() {
  const o = choix[actif];
  if (!o) {
    $('#prix').textContent = '';
    $('#phrase').textContent = 'Pas encore de prix. Ils arrivent au prochain scan.';
    $('#reserver').hidden = $('#envoyer').hidden = $('#trajet').hidden = true;
    return;
  }
  $('#trajet').hidden = false;
  afficherPrix(o.prix);
  const ou = (o.correspondances ?? []).map((l) => nomVille(l.id)).join(' et ');
  const comment = o.escales === 0 ? 'Direct' : `${escales(o.escales)}${ou ? ` à ${ou}` : ''}`;
  $('#phrase').innerHTML = `<span class="lu">${euros(o.prix)} aller-retour. </span><span class="une"><b>${ech(comment)}</b>, ${ech(o.compagnie.replace(/ (Airlines|Air Lines|Airways)\b/g, ''))}</span><span class="lu"> ${duree(o.duree)}. </span>${ech(periode(o.cle))}`;
  $('#curseur').setAttribute('aria-valuetext', `${euros(o.prix)}, ${duree(o.duree)}, ${escales(o.escales)}`);
  $$('#durees span').forEach((x, i) => x.classList.toggle('ici', i === actif));
  $('#vol').innerHTML = fiche(o);
  achat($('#vol'), o);
  images($('#vol'));
  jauge();
  tracerGlobe(o);
}

function tracerGlobe(o) {
  const ids = o.vols?.length ? [o.vols[0].de, ...o.vols.map((x) => x.vers)] : [o.de, o.vers];
  if (!globe || ids.some((id) => !aeroports[id])) return;
  let t = 0;
  const etapes = (o.vols?.length ? o.vols : [{ duree: o.duree }]).map((x, i) => {
    const e = { debut: t, duree: x.duree || 1 };
    t += e.duree + (o.correspondances?.[i]?.duree ?? 0);
    return e;
  });
  total = Math.max(o.duree, etapes.at(-1).debut + etapes.at(-1).duree);
  arrets = etapes.slice(0, -1).map((e, i) => [e.debut + e.duree, etapes[i + 1].debut, nomVille(ids[i + 1])]);
  globe({ lieux: ids.map((id) => ({ lat: aeroports[id][0], lon: aeroports[id][1], nom: nomVille(id) })), etapes, minutes: total });
}
let total = 0;
let arrets = [];
const horloge = (m) => {
  const a = arrets.find(([de, vers]) => m > de && m < vers);
  const texte = `${a ? `En escale à ${a[2]}, ` : ''}${duree(m)} sur ${duree(total)}`;
  if ($('#horloge').textContent !== texte) $('#horloge').textContent = texte;
};

// ---------- Le détail d'un vol ----------
const SERVICES = [[/free wi-?fi/i, 'Wi-Fi gratuit'], [/wi-?fi/i, 'Wi-Fi payant'], [/power.*usb/i, 'Prise et USB'], [/power/i, 'Prise'], [/usb/i, 'Port USB'], [/on-demand video|live tv/i, 'Écran avec films'], [/stream/i, 'Films sur ton téléphone']];
const service = (s) => SERVICES.find(([r]) => r.test(s))?.[1];
const heure = (t) => t?.slice(11) ?? '';
// Une photo libre de droits par ville. Sans photo, la section ne s'affiche pas.
const PHOTOS = {
  miami: { fuseau: 'America/New_York', cadre: '44%', alt: 'Cabane de sauveteurs violette et orange sur la plage de Miami Beach', auteur: 'Radomianin', page: 'https://commons.wikimedia.org/wiki/File:Lifeguard_stand,_Miami_Beach.jpg', licence: ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/deed.fr'] },
  'los-angeles': { fuseau: 'America/Los_Angeles', cadre: '34%', alt: 'Le panneau Hollywood sur sa colline, sous un ciel bleu', auteur: 'Thomas Wolf, www.foto-tw.de', page: 'https://commons.wikimedia.org/wiki/File:Hollywood_Sign.jpg', licence: ['CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/deed.fr'] },
};
const FUSEAU = Intl.DateTimeFormat().resolvedOptions().timeZone?.split('/').at(-1).replaceAll('_', ' ') ?? 'local';
const LOGO = /^https:\/\/www\.gstatic\.com\/flights\//;

function fiche(o) {
  const vols = o.vols ?? [];
  const logos = [...new Set(vols.map((x) => x.logo).filter((u) => LOGO.test(u ?? '')))].slice(0, 2);
  const arret = (l, i) => ({ ...l, nuit: l.nuit || vols[i].arrivee?.slice(0, 10) !== vols[i + 1]?.depart?.slice(0, 10) });
  const pauses = (o.correspondances ?? []).map(arret);
  const jambes = vols.map((x) => parseInt(x.jambes, 10)).filter(Boolean);
  const co2 = o.co2?.kg ? `${o.co2.kg} kg${o.co2.ecart ? `, ${Math.abs(o.co2.ecart)} % de ${o.co2.ecart < 0 ? 'moins' : 'plus'} que la moyenne` : ''}` : null;
  const faits = [
    ['Aller-retour', euros(o.prix)],
    ['Prix habituel', o.habituel ? `${o.habituel[0]} à ${euros(o.habituel[1])}` : null],
    ['Place pour les jambes', jambes.length ? `${Math.min(...jambes)} cm${new Set(jambes).size > 1 ? ' au plus serré' : ''}` : null],
    ['CO₂ de l\'aller', co2],
    ['Prix vérifié', depuis(o.vu)],
  ].filter(([, x]) => x);
  const part = (m) => (m || 1) / (o.duree || 1);
  const reels = instants(vols, o.correspondances);
  let ailleurs = false; // au moins une heure est différente chez la personne qui regarde
  const lieu = (id, t, premier, ms) => {
    const ici = chezToi(ms, t);
    if (ici) ailleurs = true;
    const autreJour = t && premier && t.slice(0, 10) !== premier.slice(0, 10);
    return `<li class="lieu"><time>${heure(t)}${autreJour ? `<small>${ech(jourMois(t.slice(0, 10)))}</small>` : ''}</time><span class="fil"></span><div><b>${ech(LIEUX[id] ?? nomVille(id))} (${ech(id)})</b>${ici ? `<p class="ici">${heure(ici)} chez toi${ici.slice(0, 10) !== t.slice(0, 10) ? `, le ${ech(jourMois(ici.slice(0, 10)))}` : ''}</p>` : ''}</div></li>`;
  };
  const jambe = (x) => {
    const p = [parseInt(x.jambes, 10) ? `${parseInt(x.jambes, 10)} cm pour les jambes` : null, ...new Set((x.services ?? []).map(service).filter(Boolean))].filter(Boolean);
    return `<li class="leg-l"><span></span><span class="fil"></span><div class="leg">${duree(x.duree)} avec ${ech(x.compagnie)}${x.avion ? `, ${ech(x.avion)}` : ''}${x.numero ? `, vol ${ech(x.numero)}` : ''}
      <div class="pastilles">${x.retards ? '<span class="non">Souvent plus de 30 min de retard</span>' : ''}${p.map((s) => `<span>${ech(s)}</span>`).join('')}</div></div></li>`;
  };
  const etapes = vols.map((x, i) => {
    const l = pauses[i];
    return `${lieu(x.de, x.depart, vols[0].depart, reels[i]?.depart)}${jambe(x)}${lieu(x.vers, x.arrivee, vols[0].depart, reels[i]?.arrivee)}${l ? `<li class="attente"><span></span><span class="fil"></span><div><b>${duree(l.duree)} d'escale</b>${l.nuit ? ', avec une nuit sur place' : ''}</div></li>` : ''}`;
  }).join('');
  return `<div class="entete"><div class="compagnie">${logos.map((u) => `<img src="${ech(u)}" alt="" width="38" height="38" referrerpolicy="no-referrer">`).join('')}<span>${ech(o.compagnie)}</span></div><p>${escales(o.escales)}, ${duree(o.duree)}. ${ech(periode(o.cle))}.</p></div>
    ${vols.length ? `<div class="barres" aria-hidden="true"${vols.length < 2 ? ' hidden' : ''}>${vols.map((x, i) => `<div class="air" style="flex:${part(x.duree)}">${part(x.duree) > 0.18 ? duree(x.duree) : ''}</div>${pauses[i] ? `<div class="sol" style="flex:${part(pauses[i].duree)}">${part(pauses[i].duree) > 0.3 ? `${duree(pauses[i].duree)}<br>à ${ech(nomVille(pauses[i].id))}` : ''}</div>` : ''}`).join('')}</div>
    <ol class="heures">${etapes}</ol>` : `<p class="note" style="margin:0 0 22px">Décollage à ${ech(o.heure ?? '?')} de ${ech(LIEUX[o.de] ?? o.de)}. Les horaires complets arrivent au prochain scan de cette date.</p>`}
    <dl class="faits">${faits.map(([a, b]) => `<div><dt>${a}</dt><dd>${ech(b)}</dd></div>`).join('')}</dl>
    <p class="note" style="grid-column:1/-1">${ailleurs ? `Les heures en gras sont celles sur place. «\u00a0Chez toi\u00a0» suit le fuseau de ton appareil (${ech(FUSEAU)}). ` : 'Heures locales. '}Le lien ouvre Google Flights avec ce vol aller déjà choisi : il reste à prendre le retour, au même prix ou plus cher.${o.vers === 'FLL' ? ' Fort Lauderdale est au nord de Miami, compte le trajet en plus.' : ''}</p>`;
}
const images = (boite) => { for (const im of boite.querySelectorAll('img')) im.addEventListener('error', () => im.remove()); };

// ---------- Acheter ou envoyer un vol ----------
const ouvrirIcone = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0L7.500 7.500M12 3l4.500 4.500M6 11H5v10h14V11h-1"/></svg>';
function lienDe(o) {
  const tous = Object.keys(dest().paires).flatMap(offres);
  const [depart, retour] = o.cle.split('_');
  const uniques = (champ) => [...new Set(tous.map((x) => x[champ]).filter(Boolean))].sort();
  return lienOffre({ vols: o.vols, depart, retour, departs: uniques('de'), arrivees: uniques('vers'), voyageurs }, o.lien);
}
const achats = new WeakMap(); // le vol affiché par chaque bloc
function achat(boite, o) {
  const b = document.createElement('div');
  b.className = 'achat';
  b.innerHTML = `<div class="qui" role="group" aria-label="Nombre de voyageurs"><button type="button" data-pas="-1" aria-label="Un voyageur de moins">–</button><p aria-live="polite"></p><button type="button" data-pas="1" aria-label="Un voyageur de plus">+</button></div>
    <p class="total"></p>
    <div class="deux-boutons"><a class="bouton" target="_blank" rel="noopener noreferrer">Voir l'offre</a><button type="button" class="bouton clair partage">${ouvrirIcone}<span>Envoyer</span></button></div>`;
  if (boite.matches('.dans')) boite.prepend(b); else boite.append(b);
  achats.set(b, o);
  majAchats();
}
function majAchats() {
  for (const b of $$('.achat')) {
    const o = achats.get(b); const lien = lienDe(o);
    b.querySelector('.qui p').textContent = `${voyageurs} voyageur${voyageurs > 1 ? 's' : ''}`;
    b.querySelector('[data-pas="-1"]').disabled = voyageurs === 1;
    b.querySelector('[data-pas="1"]').disabled = voyageurs === 9;
    b.querySelector('.total').innerHTML = voyageurs > 1 ? `<b>${euros(o.prix * voyageurs)}</b> s'il reste ${voyageurs} places à ce prix. Le lien le vérifie.` : '';
    b.querySelector('a').hidden = !lien;
    if (lien) b.querySelector('a').href = lien;
  }
  const o = choix[actif]; const lien = o && lienDe(o);
  $('#reserver').hidden = !lien; $('#envoyer').hidden = !o;
  if (lien) $('#reserver').href = lien;
}
async function partager(o, bouton) {
  const ou = (o.correspondances ?? []).map((l) => nomVille(l.id)).join(' et ');
  const lien = lienDe(o);
  const url = new URL(adresseVol(ville, o.cle, o.vols), location.href.split('#')[0]).href;
  const texte = `Paris → ${dest().nom} à ${euros(o.prix)} aller-retour. ${periode(o.cle)}. ${o.compagnie}, ${escales(o.escales).toLowerCase()}${ou ? ` à ${ou}` : ''}, ${duree(o.duree)}.${lien ? `\n\nL'offre : ${lien}` : ''}\n\nTous les détails :`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Filou', text: texte, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const mot = bouton.querySelector('span');
  try { await navigator.clipboard.writeText(`${texte} ${url}`); mot.textContent = 'Copié !'; } catch { mot.textContent = 'Copie impossible'; }
  setTimeout(() => { mot.textContent = 'Envoyer'; }, 2200);
}
function boutonsAchat() {
  document.addEventListener('click', (e) => {
    const pas = e.target.closest('.achat [data-pas]'); const b = e.target.closest('.partage');
    if (pas) {
      voyageurs = Math.min(9, Math.max(1, voyageurs + Number(pas.dataset.pas)));
      try { localStorage.setItem('voyageurs', voyageurs); } catch { /* navigation privée */ }
      majAchats();
    } else if (b) partager(b.id === 'envoyer' ? choix[actif] : achats.get(b.closest('.achat')), b);
  });
}

// Quelqu'un a reçu le lien d'un vol : on ouvre directement ce vol, ou les autres de la même date s'il a disparu.
function ouvrirPartage() {
  const v = lireAdresse(location.hash);
  if (!v || !donnees.destinations[v.ville]) return;
  history.replaceState(null, '', location.pathname + location.search);
  $('#direct').checked = false;
  if (v.ville !== ville) $(`#villes [data-v="${v.ville}"]`).click();
  const liste = offres(v.cle);
  if (!liste.length) { $('#dates').scrollIntoView(); return; }
  jourChoisi = v.cle;
  const trouve = liste.some((o) => codeVol(o.vols) === v.code);
  const cran = choix.findIndex((o) => o.cle === v.cle && codeVol(o.vols) === v.code);
  if (cran >= 0) { actif = cran; $('#curseur').value = place(actif); montrerVol(); }
  calendrier();
  const boite = ouvrirJour(v.code);
  if (!trouve) boite.insertAdjacentHTML('afterbegin', '<p class="parti">Le vol qu\'on t\'a envoyé n\'est plus dans la liste. Voici les autres pour ces dates.</p>');
}
// Sur téléphone, les vols d'une date montent dans une feuille ; sur ordinateur, ils sont dans le panneau.
function ouvrirJour(code) {
  montrerJour($('#panneau'), code);
  if (matchMedia('(min-width:900px)').matches) { if (code !== undefined) $('#dates').scrollIntoView(); return $('#panneau'); }
  montrerJour($('#contenu'), code);
  if (!$('#fiche').open) $('#fiche').showModal();
  $('#fiche').scrollTop = 0;
  return $('#contenu');
}

// ---------- Le calendrier ----------
function calendrier() {
  const { fenetre, ideal } = donnees.reglages;
  const { seuil } = dest();
  const nuits = sejour(dest());
  const departs = [];
  for (let d = fenetre.debut; plus(d, nuits.min) <= fenetre.fin; d = plus(d, 1)) departs.push(d);
  const colonnes = Array.from({ length: nuits.max - nuits.min + 1 }, (_, i) => nuits.min + i);
  const rangs = [...new Set(Object.keys(dest().paires).map((c) => prixDuJour(c)?.prix).filter((p) => p >= seuil))].sort((a, b) => a - b).slice(0, 3);
  const cellule = (d, n) => {
    const r = plus(d, n);
    if (r > fenetre.fin) return '<td></td>';
    const cle = `${d}_${r}`;
    const o = prixDuJour(cle);
    const estIdeal = d === ideal.depart && r === ideal.retour;
    if (!o) {
      const jamais = !dest().paires[cle];
      return `<td><span class="rien" title="${jamais ? 'Pas encore vérifié' : 'Aucun vol trouvé'}">${jamais ? '?' : '–'}</span></td>`;
    }
    const classe = o.prix < seuil ? 'sous' : `r${rangs.indexOf(o.prix) + 1}`;
    return `<td><button type="button" class="${classe}${estIdeal ? ' ideal' : ''}" data-cle="${cle}" aria-pressed="${cle === jourChoisi}" aria-label="${ech(long(d))} au ${ech(long(r))}, ${euros(o.prix)}${estIdeal ? ', tes dates' : ''}">${ech(o.prix)}</button></td>`;
  };
  $('#calendrier').innerHTML = `<caption>Prix aller-retour en euros. Touche une date pour voir ses vols.</caption>
    <thead><tr><th scope="col">Départ</th>${colonnes.map((n) => `<th scope="col">${n}<br>nuits</th>`).join('')}</tr></thead>
    <tbody>${departs.map((d) => `<tr><th scope="row">${ech(mini(d))}</th>${colonnes.map((n) => cellule(d, n)).join('')}</tr>`).join('')}</tbody>`;
  const sous = Object.keys(dest().paires).some((c) => prixDuJour(c)?.prix < seuil);
  const texte = $('#calendrier tbody').textContent;
  $('#legende').innerHTML = `${sous ? `<div><i style="background:var(--soleil)"></i>Sous ${euros(seuil)}</div>` : ''}
    <div><i style="background:#004f54"></i><i style="background:#00767c"></i><i style="background:#7fcbc8"></i>${sous ? 'Les 3 suivants' : 'Les 3 meilleurs prix'}</div>
    <div><i class="point"></i>Tes dates</div>${texte.includes('?') ? '<div>? Pas encore vérifié</div>' : ''}${texte.includes('–') ? '<div>– Aucun vol</div>' : ''}`;
}

// Les vols d'une date : dans le panneau sur ordinateur, dans une feuille qui monte sur téléphone.
function montrerJour(boite, code) {
  const liste = jourChoisi ? offres(jourChoisi) : [];
  if (!liste.length) { boite.innerHTML = '<p class="vide">Touche un prix du calendrier pour voir ses vols.</p>'; return; }
  let i = Math.max(0, liste.indexOf(liste.find((o) => o.prix === prixDuJour(jourChoisi)?.prix && o.duree === prixDuJour(jourChoisi)?.duree)));
  if (code) i = Math.max(0, liste.findIndex((o) => codeVol(o.vols) === code));
  const nom = `offre-${boite.id}`;
  boite.innerHTML = `<p class="prix"></p><p class="jour">${ech(periode(jourChoisi))}</p>
    <fieldset class="offres"><legend class="lu">Vols disponibles</legend>${liste.map((o, n) => `<label><input type="radio" name="${nom}" value="${n}"${n === i ? ' checked' : ''}><span>${ech(o.compagnie)}</span><small>${escales(o.escales)}, ${duree(o.duree)}</small><strong>${euros(o.prix)}</strong></label>`).join('')}</fieldset>
    <div class="dans"></div>`;
  const dans = () => {
    const o = liste[i];
    boite.querySelector('.prix').textContent = euros(o.prix);
    boite.querySelector('.dans').innerHTML = fiche(o);
    achat(boite.querySelector('.dans'), o);
    images(boite);
  };
  boite.querySelector('.offres').addEventListener('change', (e) => { i = Number(e.target.value); dans(); });
  dans();
}

function feuille() {
  const d = $('#fiche');
  const fermer = () => {
    if (calme) { d.close(); return; }
    d.animate([{ transform: getComputedStyle(d).transform }, { transform: 'translateY(100%)' }], { duration: 240, easing: 'ease-in' }).finished.then(() => { d.close(); d.style.removeProperty('--tire'); });
  };
  let y0 = null; let t0 = 0;
  const poignee = d.querySelector('.poignee');
  poignee.querySelector('button').addEventListener('click', fermer);
  poignee.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; t0 = e.timeStamp; poignee.setPointerCapture(e.pointerId); });
  poignee.addEventListener('pointermove', (e) => { if (y0 !== null) d.style.setProperty('--tire', `${Math.max(0, e.clientY - y0)}px`); });
  const lacher = (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0; const vite = dy / Math.max(1, e.timeStamp - t0) > 0.5;
    y0 = null;
    if (dy > 140 || (dy > 30 && vite)) fermer(); else d.style.removeProperty('--tire');
  };
  poignee.addEventListener('pointerup', lacher); poignee.addEventListener('pointercancel', lacher);
  d.addEventListener('click', (e) => { if (e.target === d) fermer(); });
}

// ---------- La veille ----------
function jauge() {
  const o = choix[actif];
  const { ideal } = donnees.reglages;
  const h = o.habituel ?? dest().paires[`${ideal.depart}_${ideal.retour}`]?.habituel ?? Object.values(dest().paires).find((x) => x.habituel)?.habituel;
  $('#jauge').hidden = !h;
  if (!h) return;
  const min = Math.min(o.prix, h[0]) - 90; const max = Math.max(o.prix, h[1]) + 90;
  const x = (p) => ((p - min) / (max - min)) * 100;
  const ecart = Math.round(o.prix < h[0] ? h[0] - o.prix : o.prix - h[1]);
  $('#jauge').innerHTML = `<h3>${o.prix < h[0] ? `${euros(ecart)} sous le prix habituel` : o.prix > h[1] ? `${euros(ecart)} au-dessus du prix habituel` : 'Dans les prix habituels'}</h3>
    <div class="echelle"><div class="zone" style="left:${x(h[0])}%;width:${x(h[1]) - x(h[0])}%"></div>
    <span class="haut" style="left:${x(o.prix)}%">${euros(o.prix)}</span><i class="ici" style="left:${x(o.prix)}%"></i>
    <span class="bas" style="left:${x(h[0])}%">${euros(h[0])}</span><span class="bas" style="left:${x(h[1])}%">${euros(h[1])}</span></div>
    <p class="note" style="margin:0">En rose, ce que Google voit d'habitude sur ce trajet.</p>`;
}

function alerte() {
  const { seuil } = dest();
  const min = Math.min(...Object.keys(dest().paires).map((c) => offres(c)[0]?.prix ?? Infinity));
  $('#alerte').innerHTML = `<div>Message Discord si ${ech(dest().nom)} passe sous <strong>${euros(seuil)}</strong></div>
    <p>${min < seuil ? `C'est le cas : un vol est à ${euros(min)}.` : Number.isFinite(min) ? `Le moins cher est encore ${euros(min - seuil)} au-dessus.` : ''}</p>`;
}

const SCANS = [[5, 23], [16, 23]]; // heures UTC, comme dans .github/workflows/filou.yml
function rebours() {
  const t = Date.now(); const j = new Date(t);
  const prochain = [0, 1].flatMap((n) => SCANS.map(([h, m]) => Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate() + n, h, m))).find((x) => x > t);
  const s = Math.floor((prochain - t) / 1000);
  const deux = (n) => String(n).padStart(2, '0');
  $('#rebours strong').textContent = `${Math.floor(s / 3600)}:${deux(Math.floor(s / 60) % 60)}:${deux(s % 60)}`;
}

function courbe() {
  const boite = $('#courbe');
  const pts = dest().historique;
  $('#histoire').hidden = pts.length < 2;
  if (pts.length < 2) return;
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
    ${reperes.map((p) => `<path d="M${m.g} ${y(p)}H${L - m.d}" stroke="#f1e2dc"/><text x="${L}" y="${y(p) + 5}" text-anchor="end">${euros(p)}</text>`).join('')}
    <path d="M${m.g} ${y(seuil)}H${L - m.d}" stroke="#3a0d2b" stroke-width="1.500"/><text class="fort" x="${L}" y="${y(seuil) + 5}" text-anchor="end">${euros(seuil)}</text>
    <text x="${m.g}" y="${y(seuil) + 20}">Ton seuil d'alerte</text>
    <path d="M${pts.map((p) => `${x(p.jour).toFixed(1)} ${y(p.prix).toFixed(1)}`).join('L')}" fill="none" stroke="#00767c" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(fin.jour)}" cy="${y(fin.prix)}" r="6" fill="#00767c" stroke="#fff" stroke-width="2"/>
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
  $('#chiffres').innerHTML = `<table><thead><tr><th>Jour</th><th>Meilleur prix</th></tr></thead><tbody>${[...pts].reverse().map((p) => `<tr><td>${ech(jourMois(p.jour))}</td><td>${euros(p.prix)}</td></tr>`).join('')}</tbody></table>`;
}

// ---------- Ailleurs et mode d'emploi ----------
function cartes(tri) {
  const liste = [...donnees.ailleurs].sort((a, b) => (tri === 'prix' ? a.prix - b.prix : (b.remise ?? 0) - (a.remise ?? 0)));
  $('#cartes').innerHTML = liste.length ? liste.map((v) => {
    const u = google(v.lien); const balise = u ? 'a' : 'div';
    return `<${balise} class="carte"${u ? ` href="${ech(u)}" target="_blank" rel="noopener noreferrer"` : ''}>
      ${/^https:/.test(v.image ?? '') ? `<img src="${ech(v.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <span class="somme">${euros(v.prix)}${v.prixMoyen ? `<s aria-label="prix moyen ${euros(v.prixMoyen)}">${euros(v.prixMoyen)}</s>` : ''}</span>
      ${v.remise ? `<span class="remise">−${ech(v.remise)} %</span>` : ''}<h3>${ech(v.ville)}</h3>
      <p>${ech(v.pays)}<br>${ech(jourMois(v.depart))} au ${ech(jourMois(v.retour))}<br>${ech([escales(v.escales), duree(v.duree), v.compagnie].filter(Boolean).join(', '))}</p></${balise}>`;
  }).join('') : '<p class="vide">Pas encore de bon plan ailleurs. Une recherche part chaque matin.</p>';
  images($('#cartes'));
  $('#cartes').scrollTo({ left: 0 });
}

function etapes() {
  const { fenetre, remiseMin } = donnees.reglages;
  const suivies = Object.values(donnees.destinations);
  const nuits = (v) => [...new Set([sejour(v).min, sejour(v).max])].join(' à ') + ' nuits';
  const memeDuree = new Set(suivies.map(nuits)).size === 1;
  const liste = (x) => (x.length > 1 ? `${x.slice(0, -1).join(', ')} et ${x.at(-1)}` : x[0]);
  const icones = [
    '<circle cx="21" cy="21" r="14"/><path d="M32 32l12 12M21 13v16M13 21h16"/>',
    '<path d="M6 40V26M18 40V14M30 40V22M42 40V8"/>',
    '<path d="M10 34c4-4 3-8 3-14a11 11 0 0122 0c0 6-1 10 3 14zM20 41c2 3 6 3 8 0"/>',
  ];
  const textes = [
    ['Je scanne deux fois par jour', `Google Flights, de Paris vers ${liste(suivies.map((v) => (memeDuree ? v.nom : `${v.nom} (${nuits(v)})`)))}, du ${jourMois(fenetre.debut)} au ${jourMois(fenetre.fin)}${memeDuree ? `, pour ${nuits(suivies[0])}` : ''}.`],
    ['Je compare prix et durée', 'Tes dates et les meilleurs prix sont revérifiés tous les deux jours. Les autres dates passent à tour de rôle.'],
    ['Je te préviens', `Un message Discord quand un prix passe sous le seuil : ${liste(suivies.map((v) => `${euros(v.seuil)} pour ${v.nom}`))}. Aussi quand une autre ville perd ${remiseMin} %.`],
  ];
  $('#etapes').innerHTML = textes.map(([t, p], i) => `<li><svg viewBox="0 0 50 50" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icones[i]}</svg><div><h3>${t}</h3><p>${ech(p)}</p></div></li>`).join('');
}

// Boutons côte à côte : la pastille glisse vers le choix actif.
function segment(boite, valeur, action) {
  const placer = () => {
    const b = boite.querySelector('[aria-pressed=true]');
    if (b) { boite.style.setProperty('--x', `${b.offsetLeft}px`); boite.style.setProperty('--l', `${b.offsetWidth}px`); }
  };
  const choisir = (v) => {
    for (const b of boite.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === v);
    placer(); action(v);
  };
  boite.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choisir(b.dataset.v); });
  new ResizeObserver(placer).observe(boite);
  choisir(valeur);
}

// Une vieille version du site gardée en mémoire par le navigateur ne sait pas toujours lire les prix récents.
// On va chercher la dernière version, une seule fois par minute pour ne jamais tourner en boucle.
async function rafraichir() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('rafraichi')) < 60000) return false;
    sessionStorage.setItem('rafraichi', Date.now());
    return (await fetch(location.pathname, { cache: 'reload' })).ok;
  } catch { return false; }
}

function photo() {
  const p = PHOTOS[ville];
  $('#photo').hidden = !p;
  if (!p) return;
  if (!$(`#vues [data-v="${ville}"]`)) {
    const img = Object.assign(new Image(), { alt: p.alt, decoding: 'async', loading: 'lazy', sizes: 'max(100vw, 117vh)' });
    img.dataset.v = ville;
    img.style.objectPosition = `${p.cadre} 50%`;
    img.addEventListener('load', () => img.classList.add('prete'));
    img.srcset = `photos/${ville}-900.webp 900w, photos/${ville}-1800.webp 1800w`;
    img.src = `photos/${ville}-900.webp`;
    $('#vues').append(img);
  }
  for (const i of $$('#vues img')) { const ici = i.dataset.v === ville; i.classList.toggle('active', ici); i.setAttribute('aria-hidden', !ici); }
  $('#credit').innerHTML = `Photo : <a href="${ech(p.page)}" target="_blank" rel="noopener noreferrer">${ech(p.auteur)}</a>, <a href="${p.licence[1]}" target="_blank" rel="noopener noreferrer">${p.licence[0]}</a>`;
  heureLaBas();
}
function heureLaBas() { const p = PHOTOS[ville]; if (p) $('#la-bas').textContent = lire(Date.now(), p.fuseau).slice(11); }

function choisirVille(id) {
  ville = id;
  try { localStorage.setItem('ville', id); } catch { /* navigation privée */ }
  for (const x of $$('.ville')) x.textContent = dest().nom;
  calculerChoix();
  const { depart, retour } = donnees.reglages.ideal;
  jourChoisi = prixDuJour(`${depart}_${retour}`) ? `${depart}_${retour}` : choix[0]?.cle ?? null;
  reglette(); montrerVol(); photo(); calendrier(); montrerJour($('#panneau')); alerte(); courbe();
}

try {
  const r = await fetch('data/deals.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  donnees = await r.json();
  const villes = Object.entries(donnees.destinations);
  $('#villes').innerHTML = villes.map(([id, v]) => `<button type="button" data-v="${ech(id)}">${ech(v.nom)}</button>`).join('');
  let memoire = null;
  try { memoire = localStorage.getItem('ville'); } catch { /* navigation privée */ }
  $('#rebours').innerHTML = `<div>Prochain scan dans environ <strong></strong></div><p>Le dernier est passé ${depuis(donnees.maj)}.</p>`;
  rebours(); setInterval(() => { rebours(); heureLaBas(); }, 1000);
  segment($('#villes'), memoire in donnees.destinations ? memoire : villes[0][0], choisirVille);
  segment($('#tri'), 'remise', cartes);
  etapes(); feuille(); boutonsAchat();
  ouvrirPartage(); addEventListener('hashchange', ouvrirPartage);
  $('#etat').textContent = `Dernier scan ${depuis(donnees.maj)}.`;
  new ResizeObserver(courbe).observe($('#histoire').parentElement);

  const curseur = $('#curseur');
  const aller = (i) => { if (i !== actif && choix[i]) { actif = i; montrerVol(); } };
  curseur.addEventListener('input', () => aller(Math.round(curseur.value * (choix.length - 1))));
  curseur.addEventListener('change', () => {
    const de = Number(curseur.value); const vers = place(actif); const t0 = performance.now();
    const pas = (t) => {
      const k = calme ? 1 : Math.min(1, Math.max(0, (t - t0) / 220));
      curseur.value = de + (vers - de) * (1 - (1 - k) ** 3);
      if (k < 1) requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  });
  curseur.addEventListener('keydown', (e) => {
    const i = { ArrowLeft: actif - 1, ArrowDown: actif - 1, ArrowRight: actif + 1, ArrowUp: actif + 1, Home: 0, End: choix.length - 1 }[e.key];
    if (i === undefined) return;
    e.preventDefault();
    aller(Math.max(0, Math.min(choix.length - 1, i)));
    curseur.value = place(actif);
  });

  $('#direct').addEventListener('change', () => { calendrier(); montrerJour($('#panneau')); });
  $('#calendrier').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    jourChoisi = b.dataset.cle;
    for (const x of $$('#calendrier button')) x.setAttribute('aria-pressed', x === b);
    ouvrirJour();
  });

  // Le globe vient en dernier : s'il ne marche pas, tout le reste est déjà là.
  await document.fonts?.ready;
  globe = creerGlobe($('#globe'), { terre, pays }, { calme, surTemps: horloge });
  if (choix[actif]) tracerGlobe(choix[actif]);
} catch (e) {
  console.error(e);
  if (!donnees || !choix.length) {
    if (await rafraichir()) location.reload();
    else $('#phrase').textContent = 'Impossible de charger les prix. Recharge la page.';
  }
}
