// Données d'exemple partagées par les tests.
import { readFileSync } from 'node:fs';

export const lire = (fichier) => JSON.parse(readFileSync(new URL(fichier, import.meta.url)));
export const config = lire('config.json'); // figée : changer un réglage ne doit pas casser les tests
export const now = new Date('2027-01-10T05:00:00Z');
export const jour = '2027-01-10';

export const vol = (prix, plus = {}) => ({
  options: [],
  prix,
  compagnie: 'Test Air',
  escales: 0,
  duree: 600,
  de: 'CDG',
  vers: 'MIA',
  heure: '10:00',
  direct: null,
  habituel: null,
  lien: 'https://www.google.com/x',
  ...plus,
});

// Un faux SerpApi : tous les vols coûtent le même prix.
export const faux = (prix, deals = []) => ({
  compte: async () => ({ total_searches_left: 250, plan_renewal_date: '2027-02-01' }),
  chercherVilles: async (c, villes) =>
    Object.fromEntries(villes.map((v) => [v.id, vol(prix, { vers: v.arrivees[0] })])),
  chercherDeals: async () => deals,
});
export const deal = {
  ville: 'Lisbonne',
  pays: 'Portugal',
  prix: 60,
  prixMoyen: 200,
  remise: 70,
  depart: '2027-07-15',
  retour: '2027-07-24',
  de: 'ORY',
  vers: 'LIS',
  escales: 0,
  duree: 150,
  compagnie: 'Test Air',
  lien: null,
  image: null,
};
