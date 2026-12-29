// Le détail d'un vol : horaires, escales, confort, CO₂.
import { chezToi, instants } from './heures.js';
import { nomAeroport, nomVille } from './lieux.js';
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

export function detail(vol) {
  return `${entete(vol)}${barres(vol)}${etapes(vol)}${faits(vol)}${note(vol)}`;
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
function heuresChezToi({ vols, correspondances }) {
  const reels = instants(vols, correspondances);
  return vols.map((v, i) => ({
    depart: chezToi(reels[i]?.depart, v.depart),
    arrivee: chezToi(reels[i]?.arrivee, v.arrivee),
  }));
}

function etapes(vol) {
  const { vols, correspondances } = vol;
  const ici = heuresChezToi(vol);
  const premierJour = jourDe(vols[0].depart);
  const suite = vols.map((v, i) => {
    const pause = correspondances[i];
    return [
      lieu(v.de, v.depart, ici[i].depart, premierJour),
      enVol(v),
      lieu(v.vers, v.arrivee, ici[i].arrivee, premierJour),
      pause ? attente(pause, jourDe(v.arrivee) !== jourDe(vols[i + 1]?.depart)) : '',
    ].join('');
  });
  return `<ol class="heures">${suite.join('')}</ol>`;
}

function lieu(id, surPlace, ici, premierJour) {
  const autreJour = surPlace && premierJour && jourDe(surPlace) !== premierJour;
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

function note(vol) {
  const decale = heuresChezToi(vol).some((h) => h.depart || h.arrivee);
  const phrases = [
    decale
      ? `Les heures en gras sont celles sur place. «\u00a0Chez toi\u00a0» suit le fuseau de ton appareil (${FUSEAU}).`
      : 'Heures locales.',
    'Le lien ouvre Google Flights avec ce vol aller déjà choisi : il reste à prendre le retour, au même prix ou plus cher.',
    vol.vers === 'FLL' ? 'Fort Lauderdale est au nord de Miami, compte le trajet en plus.' : '',
  ];
  return `<p class="note">${echapper(phrases.filter(Boolean).join(' '))}</p>`;
}
