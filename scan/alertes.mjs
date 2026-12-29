// Choisit ce qui mérite une alerte, puis l'envoie sur Discord.
import { lisible } from './dates.mjs';

const REPOS = 7 * 86400000; // pas deux fois la même alerte en une semaine...
const BAISSE = 10; // ...sauf si le prix a encore perdu 10 €

export function choisirAlertes({ suivies, ailleurs }, deja, config, now) {
  const nouveau = ({ id, prix }) => {
    const a = deja[id];
    return !a || now - Date.parse(a.quand) > REPOS || prix <= a.prix - BAISSE;
  };
  // Discord accepte 10 cartes par message : 6 pour les villes suivies, 4 pour les autres.
  return {
    suivies: suivies
      .filter((v) => v.prix != null && v.prix < v.seuil && nouveau(v))
      .sort((x, y) => x.prix / x.seuil - y.prix / y.seuil)
      .slice(0, 6),
    ailleurs: ailleurs
      .map((v) => ({ ...v, id: `${v.vers}_${v.depart}_${v.retour}` }))
      .filter((v) => v.remise != null && v.remise >= config.remiseMin && nouveau(v))
      .sort((x, y) => y.remise - x.remise)
      .slice(0, 4),
  };
}

const escales = (n) => (n == null ? '' : n === 0 ? 'direct' : n === 1 ? '1 escale' : `${n} escales`);
const duree = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : '');
// Le moins cher a parfois une très longue escale : on rappelle toujours le prix du direct.
const detail = (v) => [`${v.de} → ${v.vers}`, v.compagnie, escales(v.escales), duree(v.duree)].filter(Boolean).join(' · ')
  + (v.escales && v.direct ? `. En direct : ${v.direct.prix} €, ${v.direct.compagnie}` : '');
const dates = (v) => `${lisible(v.depart)} → ${lisible(v.retour)}`;

export function titre({ suivies, ailleurs }) {
  if (suivies.length) return `${suivies[0].ville} à ${suivies[0].prix} € aller-retour`;
  const v = ailleurs[0];
  return `${v.ville} à ${v.prix} € aller-retour (−${v.remise} %)`;
}

export function messageDiscord(choix) {
  // Discord refuse un message de plus de 6 000 caractères : le titre mène toujours à l'offre, les liens écrits s'ajoutent s'il y a la place.
  let reste = 5200;
  const liens = (v) => {
    const l = [v.lien && `[Voir l'offre](${v.lien})`, v.page && `[Voir sur Filou](${v.page})`].filter(Boolean).join(' · ');
    if (!l || l.length + 400 > reste) return '';
    reste -= l.length;
    return `\n${l}`;
  };
  const carte = (v, couleur) => ({
    title: `${v.ville} · ${v.prix} € aller-retour${v.remise ? ` (−${v.remise} %)` : ''}`.slice(0, 250),
    url: v.lien ?? undefined,
    description: `${dates(v)}\n${detail(v)}`.slice(0, 300) + liens(v),
    color: couleur,
  });
  return {
    username: 'Filou',
    content: `**${titre(choix)}** · vérifie vite, les prix bougent.`,
    embeds: [
      ...choix.suivies.map((v) => carte(v, 0xff4f8b)),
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
