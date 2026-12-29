// Lance un scan : lit les réglages et les données, puis enregistre le résultat.
import { readFile, writeFile } from 'node:fs/promises';
import { scanner } from './scanner.mjs';

const fichier = (chemin) => new URL(`../${chemin}`, import.meta.url);
const CONFIG = fichier('config.json');
const DONNEES = fichier('site/data/deals.json');
const ETAT = fichier('donnees/etat.json');

async function lire(f, defaut) {
  try {
    return JSON.parse(await readFile(f, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT' && defaut !== undefined) return defaut;
    throw e;
  }
}
const ecrire = (f, contenu) => writeFile(f, `${JSON.stringify(contenu, null, 1)}\n`);

async function lancer() {
  if (!process.env.SERPAPI_KEY) {
    console.log('::warning::SERPAPI_KEY manque : aucun prix cherché. Voir le README.');
    return [];
  }
  const { donnees, etat, erreurs } = await scanner({
    config: await lire(CONFIG),
    donnees: await lire(DONNEES, null),
    etat: await lire(ETAT, {}),
    env: process.env,
  });
  if (donnees) await ecrire(DONNEES, donnees);
  await ecrire(ETAT, etat);
  return erreurs;
}

const erreurs = await lancer().catch((e) => [e.message]);
for (const e of erreurs) console.log(`::error::${e}`);
if (erreurs.length) process.exitCode = 1;
