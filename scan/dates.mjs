// Dates au format AAAA-MM-JJ, calculées en UTC pour éviter les décalages d'heure d'été.
const JOUR = 86400000;

export const enMs = (d) => Date.parse(d + 'T00:00:00Z');
export const ajouter = (d, n) => new Date(enMs(d) + n * JOUR).toISOString().slice(0, 10);
export const ecart = (a, b) => Math.round((enMs(b) - enMs(a)) / JOUR);
export const aujourdhui = (now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(now);

const court = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const lisible = (d) => court.format(new Date(enMs(d)));
