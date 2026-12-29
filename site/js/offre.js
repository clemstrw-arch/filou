// Fabrique le lien Google Flights qui ouvre une offre précise : le vol aller est déjà choisi, il reste à prendre le retour.
// Google range la recherche dans le paramètre "tfs" (format Protocol Buffers). Ce format n'est pas documenté :
// si Google le change, on retombe sur la recherche de la ville (voir "secours").

// ---------- Protocol Buffers : une suite de champs numérotés, en octets ----------
function entier(n) {
  const octets = [];
  for (; n > 127; n = Math.floor(n / 128)) octets.push((n & 127) | 128);
  return [...octets, n];
}
const nombre = (champ, n) => [...entier(champ * 8), ...entier(n)];
const bloc = (champ, octets) => [...entier(champ * 8 + 2), ...entier(octets.length), ...octets];
const texte = (champ, mot) =>
  bloc(
    champ,
    [...mot].map((c) => c.charCodeAt(0)),
  );

// ---------- La recherche ----------
const aeroport = (champ, id) => bloc(champ, [...nombre(1, 1), ...texte(2, id)]);

function volChoisi({ de, vers, depart, numero }) {
  const [compagnie, chiffres] = numero.split(' ');
  return bloc(4, [
    ...texte(1, de),
    ...texte(2, depart.slice(0, 10)),
    ...texte(3, vers),
    ...texte(5, compagnie),
    ...texte(6, chiffres),
  ]);
}

const trajet = (date, de, vers, vols = []) =>
  bloc(3, [
    ...texte(2, date),
    ...vols.flatMap(volChoisi),
    ...de.flatMap((id) => aeroport(13, id)),
    ...vers.flatMap((id) => aeroport(14, id)),
  ]);

const estComplet = ({ de, vers, depart, numero }) =>
  de && vers && /^\d{4}-\d\d-\d\d/.test(depart ?? '') && /^[A-Z0-9]{2} \d{1,4}$/.test(numero ?? '');

export function lienOffre({ vols, depart, retour, departs, arrivees, voyageurs = 1 }, secours = null) {
  if (!vols?.length || !vols.every(estComplet)) return secours;
  const adultes = Array.from({ length: voyageurs }, () => nombre(8, 1)).flat(); // un adulte par répétition
  const octets = [
    ...nombre(1, 28),
    ...nombre(2, 2),
    ...trajet(depart, departs, arrivees, vols),
    ...trajet(retour, arrivees, departs),
    ...adultes,
    ...nombre(9, 1), // classe éco
    ...nombre(14, 1),
    ...bloc(16, [8, 255, 255, 255, 255, 255, 255, 255, 255, 255, 1]), // sans prix maximum
    ...nombre(19, 1), // aller-retour
  ];
  const base64 = btoa(String.fromCharCode(...octets));
  const tfs = base64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `https://www.google.com/travel/flights/search?tfs=${tfs}&hl=fr&gl=fr&curr=EUR`;
}

// ---------- L'adresse d'un vol sur Filou : "#vol=miami.2027-07-17_2027-07-29.JU243-JU502" ----------
// Le code du vol retour s'ajoute au bout s'il est connu.
export const codeVol = (vols) => (vols ?? []).map((v) => (v.numero ?? '').replace(/[^A-Z0-9]/g, '')).join('-');
export const reference = (cle, vols, retour) => [cle, codeVol(vols), ...(retour ? [codeVol(retour)] : [])].join('.');
export const adresseVol = (ville, ...vol) => `#vol=${ville}.${reference(...vol)}`;

export function lireAdresse(hash) {
  const trouve = /^#vol=([a-z-]+)\.(\d{4}-\d\d-\d\d_\d{4}-\d\d-\d\d)\.([A-Z0-9-]*)(?:\.([A-Z0-9-]*))?$/.exec(hash);
  if (!trouve) return null;
  const [, ville, cle, code, retour] = trouve;
  return { ville, cle, code, ...(retour && { retour }) };
}
