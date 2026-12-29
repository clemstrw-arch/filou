// Met en forme les prix, les durées et les dates, pour le site et pour les alertes.
import { datesDe, enMs } from './dates.js';

export const echapper = (texte) => String(texte ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// \u00a0 est une espace insécable : le nombre et son unité restent sur la même ligne.
export const euros = (prix) => `${Math.round(prix)}\u00a0€`;

export function duree(minutes) {
  if (minutes == null) return '';
  const reste = String(Math.round(minutes) % 60).padStart(2, '0');
  return `${Math.floor(minutes / 60)}\u00a0h\u00a0${reste}`;
}

export function escales(nombre) {
  if (nombre == null) return '';
  if (nombre === 0) return 'Direct';
  return nombre === 1 ? '1 escale' : `${nombre} escales`;
}

export function depuis(instant) {
  const heures = Math.max(0, Math.round((Date.now() - Date.parse(instant)) / 3600000));
  if (heures < 1) return "il y a moins d'une heure";
  return heures < 48 ? `il y a ${heures} h` : `il y a ${Math.round(heures / 24)} jours`;
}

function format(options) {
  const f = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options });
  return (date) => f.format(enMs(date));
}
export const dateLongue = format({ weekday: 'long', day: 'numeric', month: 'long' }); // samedi 17 juillet
export const dateMoyenne = format({ weekday: 'short', day: 'numeric', month: 'short' }); // sam. 17 juil.
export const dateSimple = format({ day: 'numeric', month: 'long' }); // 17 juillet
export const dateCourte = format({ day: 'numeric', month: 'short' }); // 17 juil.
const jourLong = format({ weekday: 'long', day: 'numeric' }); // samedi 17
export const jourCourt = format({ weekday: 'short', day: 'numeric' }); // sam. 17

export function periode(cle) {
  const [depart, retour] = datesDe(cle);
  return `Du ${jourLong(depart)} au ${dateLongue(retour)}`;
}

// "15 au 27 juillet"
export function dates(cle) {
  const [depart, retour] = datesDe(cle);
  const memeMois = depart.slice(0, 7) === retour.slice(0, 7);
  return `${memeMois ? Number(depart.slice(8)) : dateSimple(depart)} au ${dateSimple(retour)}`;
}

// "Miami, Los Angeles et Tokyo"
export const enumerer = (mots) => (mots.length > 1 ? `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}` : mots[0]);

// Les recherches qu'il reste. Une ville qui a sa propre clé a son propre quota.
export function texteQuotas(quotas) {
  if (!quotas?.length) return '';
  const texte = ({ villes, reste, renouvellement }) =>
    `${reste}${quotas.length > 1 ? ` pour ${enumerer(villes)}` : ''}` +
    (renouvellement ? ` jusqu'au ${dateSimple(renouvellement)}` : '');
  return `Recherches restantes : ${quotas.map(texte).join(', ')}.`;
}
