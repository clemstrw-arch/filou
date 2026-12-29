// Dates au format AAAA-MM-JJ, calculées en UTC pour éviter les décalages d'heure d'été.
export const JOUR = 86400000;

export const enMs = (date) => Date.parse(`${date}T00:00:00Z`);
export const ajouter = (date, jours) => new Date(enMs(date) + jours * JOUR).toISOString().slice(0, 10);
export const ecart = (debut, fin) => Math.round((enMs(fin) - enMs(debut)) / JOUR);

// Un voyage est rangé sous la clé "départ_retour".
export const cle = (depart, retour) => `${depart}_${retour}`;
export const datesDe = (cle) => cle.split('_');
