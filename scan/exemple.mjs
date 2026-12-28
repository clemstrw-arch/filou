// Fabrique des prix d'exemple, signalés comme tels, pour voir le site avant le premier vrai scan.
import { readFile, writeFile } from 'node:fs/promises';
import { ajouter, aujourdhui, ecart } from './dates.mjs';
import { paires } from './plan.mjs';

const racine = new URL('../', import.meta.url);
const config = JSON.parse(await readFile(new URL('config.json', racine), 'utf8'));
const now = new Date();
const hasard = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const nom = 'Compagnie exemple';

const connues = {};
paires(config).forEach((p, i) => {
  if (hasard(i + 400) < 0.08) return; // quelques dates pas encore vérifiées
  const weekend = [5, 6, 0].includes(new Date(p.depart).getUTCDay()) ? 70 : 0;
  const prix = Math.round(585 + weekend + hasard(i + 1) * 190 - (i % 17 === 5 ? 95 : 0));
  const direct = hasard(i + 90) > 0.6;
  const base = { compagnie: nom, de: hasard(i + 7) > 0.5 ? 'CDG' : 'ORY', vers: hasard(i + 3) > 0.85 ? 'FLL' : 'MIA', heure: '10:35' };
  const sansEscale = { ...base, prix: direct ? prix : prix + 60 + Math.round(hasard(i + 60) * 120), escales: 0, duree: 615, vers: 'MIA' };
  connues[p.cle] = {
    ...(direct ? sansEscale : { ...base, prix, escales: 1, duree: 780 + Math.round(hasard(i) * 240) }),
    direct: sansEscale, habituel: [620, 880], lien: null, vu: new Date(now - hasard(i + 20) * 8 * 86400000).toISOString(),
  };
});
const plusBas = Math.min(...Object.values(connues).map((v) => v.prix));
for (const [k, v] of Object.entries(connues)) if (v.prix === plusBas || k === `${config.ideal.depart}_${config.ideal.retour}`) v.vu = new Date(now - 7200000).toISOString();
const jour = aujourdhui(now);
const historique = Array.from({ length: 31 }, (_, i) => {
  const reste = 30 - i;
  return { jour: ajouter(jour, -reste), prix: reste === 0 ? plusBas : Math.round(plusBas + 45 + reste * 3.2 + (hasard(Math.floor(i / 3) + 5) - 0.5) * 70) };
});
const villes = [['Lisbonne', 'Portugal', 'LIS', 89, 212, 0], ['Athènes', 'Grèce', 'ATH', 131, 298, 0], ['New York', 'États-Unis', 'JFK', 392, 780, 0], ['Marrakech', 'Maroc', 'RAK', 96, 241, 0], ['Montréal', 'Canada', 'YUL', 405, 742, 0], ['Palerme', 'Italie', 'PMO', 84, 196, 0], ['Cancún', 'Mexique', 'CUN', 561, 1010, 1], ['Reykjavik', 'Islande', 'KEF', 158, 327, 0]];
const ailleurs = villes.map(([ville, pays, vers, prix, prixMoyen, escales], i) => {
  const depart = ajouter(config.fenetre.debut, i % 6);
  return { ville, pays, prix, prixMoyen, remise: Math.round((1 - prix / prixMoyen) * 100), depart, retour: ajouter(depart, Math.min(7 + (i % 4), ecart(depart, config.fenetre.fin))), de: i % 2 ? 'ORY' : 'CDG', vers, escales, duree: 200, compagnie: nom, lien: null, image: null, vu: now.toISOString() };
});
const { fenetre, nuits, ideal, seuilMiami, remiseMin, adultes } = config;
await writeFile(new URL('site/data/deals.json', racine), JSON.stringify({
  exemple: true, maj: now.toISOString(), reglages: { fenetre, nuits, ideal, seuilMiami, remiseMin, adultes },
  miami: { paires: connues, historique }, ailleurs,
}, null, 1) + '\n');
