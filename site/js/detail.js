// Le détail d'un vol : horaires de l'aller et du retour, escales, confort, CO₂.
import { chezToi, instants, instantsRetour } from './heures.js';
import { nomAeroport, nomVille } from './lieux.js';
import { $$ } from './page.js';
import { changeDeJour, retourChoisi, retoursDe } from './retour.js';
import { dateCourte, depuis, duree, echapper, escales, euros, periode } from './textes.js';
import { valise } from './valise.js';

// Google décrit les services en anglais. La première règle qui correspond gagne.
const SERVICES = [
  [/free wi-?fi/i, 'Wi-Fi gratuit'],
  [/wi-?fi/i, 'Wi-Fi payant'],
  [/power.*usb/i, 'Prise et USB'],
  [/power/i, 'Prise'],
  [/usb/i, 'Port USB'],
  [/on-demand video|live tv/i, 'Écran avec films'],
  [/stream/i, 'Films sur ton téléphone'],
];
const FUSEAU = Intl.DateTimeFormat().resolvedOptions().timeZone?.split('/').at(-1).replaceAll('_', ' ') ?? 'local';

// Une heure est écrite "2027-07-15 20:50".
const jourDe = (instant) => instant?.slice(0, 10);
const heureDe = (instant) => instant?.slice(11) ?? '';

let listes = 0; // chaque liste de retours a son propre nom, sinon choisir dans l'une changerait l'autre

export function detail(vol) {
  const retours = retoursDe(vol);
  const trajet = retours.length ? deuxSens(vol, retours) : aller(vol);
  return `${entete(vol)}${trajet}${faits(vol)}${note(vol, retours)}`;
}

const aller = (vol) => barres(vol) + etapes(vol, instants(vol.vols, vol.correspondances), jourDe(vol.vols[0].depart));
const retour = (vol) => barres(vol) + etapes(vol, instantsRetour(vol.vols, vol.correspondances));

// L'aller ou le retour, au choix. S'il y a plusieurs retours, on peut les comparer.
function deuxSens(vol, retours) {
  const bouton = (sens, nom, minutes) =>
    `<button type="button" data-sens="${sens}" aria-pressed="${sens === 'aller'}">${nom} <small>${duree(minutes)}</small></button>`;
  const auMemePrix = retours.length === 1 && retours[0].prix === vol.prix;
  const choisi = vol.retours.choisi ?? 0;
  return `<div class="sens" role="group" aria-label="Sens du voyage">
      ${bouton('aller', 'Aller', vol.duree)}${bouton('retour', 'Retour', retourChoisi(vol).duree)}
    </div>
    <div class="un-sens" data-sens="aller">${aller(vol)}</div>
    <div class="un-sens" data-sens="retour" hidden>
      ${auMemePrix ? '' : choixDuRetour(retours, choisi)}
      ${retours.map((r, i) => `<div class="un-retour"${i === choisi ? '' : ' hidden'}>${retour(r)}</div>`).join('')}
    </div>`;
}

function choixDuRetour(retours, choisi) {
  const nom = `retour-${++listes}`;
  const choix = (r, i) => `<label>
      <input type="radio" name="${nom}" value="${i}" data-duree="${duree(r.duree)}"${i === choisi ? ' checked' : ''}>
      <span>${echapper(r.compagnie)}</span><small>${escales(r.escales)}, ${duree(r.duree)}</small>
      <strong>${euros(r.prix)}</strong>
    </label>`;
  return `<fieldset class="offres"><legend>Prix de l'aller-retour avec ce retour</legend>${retours.map(choix).join('')}</fieldset>`;
}

export function brancherDetails() {
  document.addEventListener('click', (e) => {
    const bouton = e.target.closest('.sens button');
    if (!bouton) return;
    const boite = bouton.closest('.sens').parentElement;
    for (const b of $$('.sens button', boite)) b.setAttribute('aria-pressed', b === bouton);
    for (const x of $$('.un-sens', boite)) x.hidden = x.dataset.sens !== bouton.dataset.sens;
  });
  document.addEventListener('change', ({ target }) => {
    const sens = target.closest('.un-sens');
    if (!sens) return;
    $$('.un-retour', sens).forEach((x, i) => (x.hidden = i !== Number(target.value)));
    sens.parentElement.querySelector('.sens [data-sens="retour"] small').textContent = target.dataset.duree;
  });
}

function entete(vol) {
  const logos = [...new Set(vol.vols.map((v) => v.logo).filter(Boolean))].slice(0, 2);
  const images = logos.map(
    (url) => `<img src="${echapper(url)}" alt="" width="38" height="38" referrerpolicy="no-referrer">`,
  );
  return `<div class="entete">
    <div class="compagnie">${images.join('')}<span>${echapper(vol.compagnie)}</span></div>
    <p>${escales(vol.escales)}, ${duree(vol.duree)}. ${echapper(periode(vol.cle))}.</p>
  </div>`;
}

// Le voyage en une ligne, à l'échelle du temps. Une étape trop courte n'a pas la place d'écrire sa durée.
function barres({ vols, correspondances, duree: total }) {
  if (vols.length < 2) return '';
  const part = (minutes) => (minutes || 1) / (total || 1);
  const barre = (classe, minutes, partMin, texte) =>
    `<div class="${classe}" style="flex:${part(minutes)}">${part(minutes) > partMin ? texte : ''}</div>`;
  const suite = vols.map((v, i) => {
    const pause = correspondances[i];
    const enVol = barre('air', v.duree, 0.18, duree(v.duree));
    if (!pause) return enVol;
    return enVol + barre('sol', pause.duree, 0.3, `${duree(pause.duree)}<br>à ${echapper(nomVille(pause.id))}`);
  });
  return `<div class="barres" aria-hidden="true">${suite.join('')}</div>`;
}

// L'heure de la personne qui regarde, au décollage et à l'atterrissage de chaque vol. null si c'est la même que sur place.
// "reels" : l'instant exact de chaque vol.
function heuresChezToi(vols, reels) {
  return vols.map((v, i) => ({
    depart: chezToi(reels[i]?.depart, v.depart),
    arrivee: chezToi(reels[i]?.arrivee, v.arrivee),
  }));
}

// "jourConnu" : le jour qu'il est inutile d'écrire à chaque étape.
function etapes({ vols, correspondances }, reels, jourConnu) {
  const ici = heuresChezToi(vols, reels);
  const suite = vols.map((v, i) => {
    const pause = correspondances[i];
    return [
      lieu(v.de, v.depart, ici[i].depart, jourConnu),
      enVol(v),
      lieu(v.vers, v.arrivee, ici[i].arrivee, jourConnu),
      pause ? attente(pause, changeDeJour(vols, i)) : '',
    ].join('');
  });
  return `<ol class="heures">${suite.join('')}</ol>`;
}

function lieu(id, surPlace, ici, jourConnu) {
  const autreJour = surPlace && jourDe(surPlace) !== jourConnu;
  const date = autreJour ? `<small>${dateCourte(jourDe(surPlace))}</small>` : '';
  const dateIci = ici && jourDe(ici) !== jourDe(surPlace) ? `, le ${dateCourte(jourDe(ici))}` : '';
  return `<li class="lieu">
    <time>${heureDe(surPlace)}${date}</time><span class="fil"></span>
    <div><b>${echapper(nomAeroport(id))} (${echapper(id)})</b>${
      ici ? `<p class="ici">${heureDe(ici)} chez toi${dateIci}</p>` : ''
    }</div>
  </li>`;
}

function enVol(v) {
  const resume = [`${duree(v.duree)} avec ${v.compagnie}`, v.avion, v.numero && `vol ${v.numero}`];
  const place = parseInt(v.jambes, 10);
  const services = v.services.map((s) => SERVICES.find(([regle]) => regle.test(s))?.[1]);
  const pastilles = [place ? `${place} cm pour les jambes` : null, ...new Set(services)].filter(Boolean);
  return `<li><span></span><span class="fil"></span><div class="leg">${echapper(resume.filter(Boolean).join(', '))}
    <div class="pastilles">${v.retards ? '<span class="non">Souvent plus de 30 min de retard</span>' : ''}${pastilles
      .map((p) => `<span>${echapper(p)}</span>`)
      .join('')}</div></div></li>`;
}

const attente = (pause, changeDeJour) =>
  `<li class="attente"><span></span><span class="fil"></span><div><b>${duree(pause.duree)} d'escale</b>${
    pause.nuit || changeDeJour ? ', avec une nuit sur place' : ''
  }</div></li>`;

function faits(vol) {
  const { prix, habituel, vols, co2, vu } = vol;
  const jambes = vols.map((v) => parseInt(v.jambes, 10)).filter(Boolean);
  const auPlusSerre = new Set(jambes).size > 1 ? ' au plus serré' : '';
  const bagage = valise(vol);
  const liste = [
    ['Aller-retour', euros(prix)],
    ['Prix habituel', habituel && `${habituel[0]} à ${euros(habituel[1])}`],
    ['Valise en soute', bagage.texte, bagage.lien],
    ['Si tu annules', vol.nonRemboursable && 'Non remboursé'],
    ['Place pour les jambes', jambes.length && `${Math.min(...jambes)} cm${auPlusSerre}`],
    ["CO₂ de l'aller", co2?.kg && `${co2.kg} kg${comparerCo2(co2.ecart)}`],
    ['Prix vérifié', depuis(vu)],
    ['Retour vérifié', vol.retours?.choix.length && depuis(vol.retours.vu)],
  ];
  return `<dl class="faits">${liste
    .filter(([, valeur]) => valeur)
    .map(([nom, valeur, lien]) => `<div><dt>${nom}</dt><dd>${echapper(valeur)}</dd>${lien ? voir(lien) : ''}</div>`)
    .join('')}</dl>`;
}

const voir = ({ nom, url }) =>
  `<dd class="voir"><a href="${url}" target="_blank" rel="noopener noreferrer">${echapper(nom)}</a></dd>`;

const comparerCo2 = (ecart) =>
  ecart ? `, ${Math.abs(ecart)} % de ${ecart < 0 ? 'moins' : 'plus'} que la moyenne` : '';

function note(vol, retours) {
  const ici = heuresChezToi(vol.vols, instants(vol.vols, vol.correspondances));
  const decale = ici.some((h) => h.depart || h.arrivee);
  const phrases = [
    decale
      ? `Les heures en gras sont celles sur place. «\u00a0Chez toi\u00a0» suit le fuseau de ton appareil (${FUSEAU}).`
      : 'Heures locales.',
    `Le lien ouvre Google Flights avec ce vol aller déjà choisi : il reste à ${
      retours.length ? 'y prendre le retour que tu as vu ici' : 'prendre le retour, au même prix ou plus cher'
    }.`,
    vol.vers === 'FLL' ? 'Fort Lauderdale est au nord de Miami, compte le trajet en plus.' : '',
  ];
  return `<p class="note">${echapper(phrases.filter(Boolean).join(' '))}</p>`;
}
