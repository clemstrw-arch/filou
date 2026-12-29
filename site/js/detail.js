// Le détail d'un vol, à l'aller ou au retour : horaires, escales, confort, CO₂.
import { chezToi, instants, instantsRetour } from './heures.js';
import { nomAeroport } from './lieux.js';
import { changeDeJour, retoursDe, texteDuree, trajetDe } from './retour.js';
import { dateCourte, depuis, duree, echapper, escales, euros } from './textes.js';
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

export function detail(vol, sens) {
  const trajet = trajetDe(vol, sens);
  const retours = sens === 'retour' ? retoursDe(vol) : [];
  return `
    ${boutonsSens(sens, (s) => texteDuree(vol, s))}
    ${retours.length > 1 ? choixDuRetour(retours, vol.retours.choisi ?? 0) : ''}
    ${trajet ? leTrajet(trajet, sens) + faits(vol, trajet, sens) : RETOUR_INCONNU}`;
}

const RETOUR_INCONNU = `<p class="vide">Filou n'a pas encore cherché ce retour. Le prix affiché comprend le retour le moins cher, qui peut être long.</p>`;

// "precision" donne ce qui s'écrit à côté de "Aller" et de "Retour".
export function boutonsSens(choisi, precision = () => '') {
  const bouton = (sens, nom) =>
    `<button type="button" data-sens="${sens}" aria-pressed="${sens === choisi}">${nom} <small>${precision(sens)}</small></button>`;
  return `<div class="sens" role="group" aria-label="Sens du voyage">${bouton('aller', 'Aller')}${bouton('retour', 'Retour')}</div>`;
}

let listes = 0; // chaque liste de retours a son propre nom, sinon choisir dans l'une changerait l'autre

function choixDuRetour(retours, choisi) {
  const nom = `retour-${++listes}`;
  const choix = ({ compagnie, escales: nombre, duree: minutes, prix }, i) =>
    ligneVol({ nom, i, choisi, compagnie, nombre, minutes, prix });
  return `<fieldset class="offres retours"><legend>Prix de tout le voyage avec ce retour</legend>${retours.map(choix).join('')}</fieldset>`;
}

// Un vol dans une liste où l'on en choisit un.
export const ligneVol = ({ nom, i, choisi, compagnie, nombre, minutes, prix }) => `<label>
    <input type="radio" name="${nom}" value="${i}"${i === choisi ? ' checked' : ''}>
    <span>${echapper(compagnie)}</span><small>${escales(nombre)}, ${duree(minutes)}</small>
    <strong>${euros(prix)}</strong>
  </label>`;

// Appelle "surSens" ou "surRetour" quand la personne change de sens ou de retour dans cette boîte.
export function ecouterDetail(boite, { surSens, surRetour }) {
  boite.addEventListener('click', (e) => {
    const bouton = e.target.closest('.sens button');
    if (bouton) surSens(bouton.dataset.sens);
  });
  boite.addEventListener('change', (e) => {
    if (e.target.closest('.retours')) surRetour(Number(e.target.value));
  });
}

// ---------- Les horaires ----------
function leTrajet({ vols, correspondances, compagnie, escales: nombre }, sens) {
  const logos = [...new Set(vols.map((v) => v.logo).filter(Boolean))].slice(0, 2);
  const images = logos.map(
    (url) => `<img src="${echapper(url)}" alt="" width="32" height="32" referrerpolicy="no-referrer">`,
  );
  // L'instant exact de chaque vol, pour écrire l'heure de la personne qui regarde. null si c'est la même que sur place.
  const reels = (sens === 'retour' ? instantsRetour : instants)(vols, correspondances);
  const ici = vols.map((v, i) => ({
    depart: chezToi(reels[i]?.depart, v.depart),
    arrivee: chezToi(reels[i]?.arrivee, v.arrivee),
  }));
  const memeCompagnie = vols.every((v) => v.compagnie === vols[0].compagnie);
  let jour = null; // la date ne s'écrit que lorsqu'elle change
  const lieu = (id, surPlace, heureIci) => {
    const change = surPlace && jourDe(surPlace) !== jour;
    jour = jourDe(surPlace) ?? jour;
    return etape(id, surPlace, heureIci, change);
  };
  const suite = vols.map((v, i) => {
    const pause = correspondances[i];
    return [
      lieu(v.de, v.depart, ici[i].depart),
      enVol(v, memeCompagnie),
      lieu(v.vers, v.arrivee, ici[i].arrivee),
      pause ? attente(pause, changeDeJour(vols, i)) : '',
    ].join('');
  });
  const decale = ici.some((h) => h.depart || h.arrivee);
  return `<div class="horaires">
    <p class="compagnie">${images.join('')}<b>${echapper(compagnie)}</b><span>${escales(nombre)}</span></p>
    <ol class="heures">${suite.join('')}</ol>
    <p class="note">${decale ? `Heures sur place. «\u00a0Chez toi\u00a0» suit l'horloge de ton appareil (${echapper(FUSEAU)}).` : 'Heures sur place.'}</p>
  </div>`;
}

function etape(id, surPlace, ici, avecDate) {
  const date = avecDate ? `<small>${dateCourte(jourDe(surPlace))}</small>` : '';
  const dateIci = ici && jourDe(ici) !== jourDe(surPlace) ? `, le ${dateCourte(jourDe(ici))}` : '';
  return `<li class="lieu">
    <time>${heureDe(surPlace)}${date}</time><span class="fil"></span>
    <div><b>${echapper(nomAeroport(id))} (${echapper(id)})</b>${
      ici ? `<p class="ici">${heureDe(ici)} chez toi${dateIci}</p>` : ''
    }</div>
  </li>`;
}

// La compagnie est déjà écrite en haut : on ne la répète que si elle change d'un vol à l'autre.
function enVol(v, memeCompagnie) {
  const avec = memeCompagnie ? '' : ` avec ${v.compagnie}`;
  const resume = [duree(v.duree) + avec, v.avion, v.numero && `vol\u00a0${v.numero.replace(' ', '\u00a0')}`];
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

// ---------- Les informations pratiques ----------
function faits(vol, { co2 }, sens) {
  const { habituel } = vol;
  const bagage = valise(vol);
  const liste = [
    ['Prix habituel', habituel && `${habituel[0]} à ${euros(habituel[1])}`],
    ['Valise en soute', bagage.texte, bagage.lien],
    ['Si tu annules', vol.nonRemboursable && 'Non remboursé'],
    ['CO₂', co2?.kg && `${co2.kg} kg`, null, comparerCo2(co2?.ecart)],
    ['Prix vérifié', depuis(sens === 'retour' ? vol.retours.vu : vol.vu)],
    ['À savoir', vol.vers === 'FLL' && 'Fort Lauderdale est au nord de Miami'],
  ];
  return `<dl class="faits">${liste
    .filter(([, valeur]) => valeur)
    .map(([nom, valeur, lien, precision]) => {
      const suite = lien ? voir(lien) : (precision ?? '');
      return `<div><dt>${nom}</dt><dd>${echapper(valeur)}${suite && `<small>${suite}</small>`}</dd></div>`;
    })
    .join('')}</dl>`;
}

const voir = ({ nom, url }) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${echapper(nom)}</a>`;

const comparerCo2 = (ecart) => (ecart ? `${Math.abs(ecart)} % de ${ecart < 0 ? 'moins' : 'plus'} que la moyenne` : '');
