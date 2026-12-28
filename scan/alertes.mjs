// Choisit ce qui mérite une alerte, puis l'envoie sur Discord.
import { lisible } from './dates.mjs';

const REPOS = 7 * 86400000; // pas deux fois la même alerte en une semaine...
const BAISSE = 10; // ...sauf si le prix a encore perdu 10 €

export function choisirAlertes({ miami, ailleurs }, deja, config, now) {
  const nouveau = (id, prix) => {
    const a = deja[id];
    return !a || now - Date.parse(a.quand) > REPOS || prix <= a.prix - BAISSE;
  };
  const m = miami
    .filter((v) => v.prix != null && v.prix < config.seuilMiami)
    .map((v) => ({ ...v, id: `miami_${v.cle}`, ville: 'Miami' }));
  const a = ailleurs
    .filter((v) => v.remise != null && v.remise >= config.remiseMin)
    .map((v) => ({ ...v, id: `${v.vers}_${v.depart}_${v.retour}` }))
    .sort((x, y) => y.remise - x.remise);
  return {
    miami: m.filter((v) => nouveau(v.id, v.prix)).sort((x, y) => x.prix - y.prix).slice(0, 4),
    ailleurs: a.filter((v) => nouveau(v.id, v.prix)).slice(0, 6),
  };
}

const escales = (n) => (n == null ? '' : n === 0 ? 'direct' : n === 1 ? '1 escale' : `${n} escales`);
const duree = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : '');
// Le moins cher a parfois une très longue escale : on rappelle toujours le prix du direct.
const detail = (v) => [`${v.de} → ${v.vers}`, v.compagnie, escales(v.escales), duree(v.duree)].filter(Boolean).join(' · ')
  + (v.escales && v.direct ? `. En direct : ${v.direct.prix} €, ${v.direct.compagnie}` : '');
const dates = (v) => `${lisible(v.depart)} → ${lisible(v.retour)}`;

export function titre({ miami, ailleurs }) {
  if (miami.length) return `Miami à ${miami[0].prix} € aller-retour`;
  const v = ailleurs[0];
  return `${v.ville} à ${v.prix} € aller-retour (−${v.remise} %)`;
}

export function messageDiscord(choix) {
  const carte = (v, couleur) => ({
    title: `${v.ville} · ${v.prix} € aller-retour${v.remise ? ` (−${v.remise} %)` : ''}`.slice(0, 250),
    url: v.lien ?? undefined,
    description: `${dates(v)}\n${detail(v)}`.slice(0, 1000),
    color: couleur,
  });
  return {
    username: 'Filou',
    content: `**${titre(choix)}** · vérifie vite, les prix bougent.`,
    embeds: [
      ...choix.miami.map((v) => carte(v, 0xff4f8b)),
      ...choix.ailleurs.map((v) => carte(v, 0x007f86)),
    ],
    allowed_mentions: { parse: [] },
  };
}

// Renvoie false si Discord n'est pas configuré. L'adresse du webhook est secrète : jamais dans un message d'erreur.
export async function envoyer(choix, webhook) {
  if (!webhook) return false;
  let reponse;
  try {
    reponse = await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(messageDiscord(choix)),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw new Error(`Discord injoignable (${e.cause?.code ?? e.name})`);
  }
  if (!reponse.ok) throw new Error(`Discord a répondu ${reponse.status}`);
  return true;
}
