// Choisit ce qui mérite une alerte, puis l'envoie sur Discord et par e-mail.
import nodemailer from 'nodemailer';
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
    miami: m.filter((v) => nouveau(v.id, v.prix)).sort((x, y) => x.prix - y.prix),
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
      ...choix.miami.slice(0, 4).map((v) => carte(v, 0xff4f8b)),
      ...choix.ailleurs.map((v) => carte(v, 0x007f86)),
    ],
    allowed_mentions: { parse: [] },
  };
}

const ech = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function messageMail(choix) {
  const tout = [...choix.miami, ...choix.ailleurs];
  const ligne = (v) => `
    <tr><td style="padding:16px 0;border-top:1px solid #f3c9d8">
      <div style="font-size:20px;font-weight:700;color:#3a0d2b">${ech(v.ville)} · ${ech(v.prix)} €${v.remise ? ` <span style="color:#00666c">−${ech(v.remise)} %</span>` : ''}</div>
      <div style="margin:4px 0 10px;color:#5d3a50">${ech(dates(v))}<br>${ech(detail(v))}</div>
      ${v.lien ? `<a href="${ech(v.lien)}" style="display:inline-block;padding:11px 18px;border-radius:99px;background:#3a0d2b;color:#fff;text-decoration:none;font-weight:600">Voir sur Google Flights</a>` : ''}
    </td></tr>`;
  return {
    subject: titre(choix),
    text: tout.map((v) => `${v.ville} : ${v.prix} € aller-retour\n${dates(v)}\n${detail(v)}\n${v.lien ?? ''}`).join('\n\n'),
    html: `<div style="background:#ffe3ec;padding:24px 12px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5">
      <table role="presentation" style="max-width:520px;margin:auto;background:#fff;border-radius:20px;padding:24px;width:100%">
      <tr><td><div style="font-size:26px;font-weight:800;color:#3a0d2b;padding-bottom:16px">${ech(titre(choix))}</div></td></tr>
      ${tout.map(ligne).join('')}
      <tr><td style="padding-top:16px;border-top:1px solid #f3c9d8;color:#5d3a50;font-size:14px">Prix par personne relevés à l'instant sur Google Flights. Ils peuvent changer avant ta réservation.</td></tr>
      </table></div>`,
  };
}

// Renvoie les canaux qui ont marché et ceux qui ont échoué.
export async function envoyer(choix, env) {
  const canaux = [];
  if (env.DISCORD_WEBHOOK) {
    canaux.push(['Discord', async () => {
      const r = await fetch(env.DISCORD_WEBHOOK, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(messageDiscord(choix)),
        signal: AbortSignal.timeout(20000),
      }).catch((e) => { throw new Error(`injoignable (${e.name})`); });
      if (!r.ok) throw new Error(`réponse ${r.status}`);
    }]);
  }
  if (env.SMTP_USER && env.SMTP_PASS) {
    canaux.push(['E-mail', async () => {
      const port = Number(env.SMTP_PORT || 465);
      const poste = nodemailer.createTransport({
        host: env.SMTP_HOST || 'smtp.gmail.com', port, secure: port === 465,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      });
      await poste.sendMail({
        from: { name: 'Filou', address: env.SMTP_USER },
        to: env.EMAIL_TO || env.SMTP_USER,
        ...messageMail(choix),
      }).catch((e) => { throw new Error(e.code || e.name); });
    }]);
  }
  const ok = [];
  const rates = [];
  for (const [nom, action] of canaux) {
    try { await action(); ok.push(nom); } catch (e) { rates.push(`${nom} : ${e.message}`); }
  }
  return { ok, rates, aucun: canaux.length === 0 };
}
