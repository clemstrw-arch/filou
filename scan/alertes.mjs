// Choisit ce qui mérite une alerte, puis l'envoie sur Discord.
import { cle, JOUR } from '../site/js/dates.js';
import { dateMoyenne, duree, escales } from '../site/js/textes.js';

const REPOS = 7 * JOUR; // pas deux fois la même alerte en une semaine...
const BAISSE = 10; // ...sauf si le prix a encore perdu 10 €

// Discord accepte 10 cartes par message.
const SUIVIES_MAX = 6;
const AILLEURS_MAX = 4;

// Il refuse aussi un message de plus de 6 000 caractères, les liens étant ce qui prend le plus de place.
const PLACE = 5200;
const CARTE_SANS_LIENS = 400;

const ROSE = 0xff4f8b;
const VERT = 0x007f86;

export function choisirAlertes({ suivies, ailleurs }, deja, { remiseMin }, maintenant) {
  const nouvelle = ({ id, prix }) => {
    const avant = deja[id];
    return !avant || maintenant - Date.parse(avant.quand) > REPOS || prix <= avant.prix - BAISSE;
  };
  return {
    suivies: suivies
      .filter((v) => v.prix < v.seuil && nouvelle(v))
      .sort((a, b) => a.prix / a.seuil - b.prix / b.seuil)
      .slice(0, SUIVIES_MAX),
    ailleurs: ailleurs
      .map((v) => ({ ...v, id: `${v.vers}_${cle(v.depart, v.retour)}` }))
      .filter((v) => v.remise != null && v.remise >= remiseMin && nouvelle(v))
      .sort((a, b) => b.remise - a.remise)
      .slice(0, AILLEURS_MAX),
  };
}

const resume = (v) => `${v.ville} à ${v.prix} € aller-retour${v.remise ? ` (−${v.remise} %)` : ''}`;

function description(v) {
  const vol = [`${v.de} → ${v.vers}`, v.compagnie, escales(v.escales).toLowerCase(), duree(v.duree)];
  // Le moins cher a parfois une très longue escale : on rappelle toujours le prix du direct.
  const direct = v.escales && v.direct ? `. En direct : ${v.direct.prix} €, ${v.direct.compagnie}` : '';
  return `${dateMoyenne(v.depart)} → ${dateMoyenne(v.retour)}\n${vol.filter(Boolean).join(' · ')}${direct}`;
}

export function messageDiscord({ suivies, ailleurs }) {
  let place = PLACE;
  // Le titre d'une carte mène toujours à l'offre. Les liens écrits en dessous s'ajoutent s'il reste de la place.
  const liens = (v) => {
    const texte = [v.lien && `[Voir l'offre](${v.lien})`, v.page && `[Voir sur Filou](${v.page})`]
      .filter(Boolean)
      .join(' · ');
    if (!texte || texte.length + CARTE_SANS_LIENS > place) return '';
    place -= texte.length;
    return `\n${texte}`;
  };
  const carte = (couleur) => (v) => ({
    title: resume(v).slice(0, 250),
    url: v.lien ?? undefined,
    description: description(v).slice(0, 300) + liens(v),
    color: couleur,
  });
  return {
    username: 'Filou',
    content: `**${resume(suivies[0] ?? ailleurs[0])}** · vérifie vite, les prix bougent.`,
    embeds: [...suivies.map(carte(ROSE)), ...ailleurs.map(carte(VERT))],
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
