// Fabrique le lien Google Flights qui ouvre une offre précise : le vol aller est déjà choisi, il reste à prendre le retour.
// Google range la recherche dans le paramètre "tfs" (format Protocol Buffers). Ce format n'est pas documenté :
// si Google le change, on retombe sur la recherche de la ville (voir "secours").
const varint = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return o; };
const nombre = (champ, n) => [...varint(champ * 8), ...varint(n)];
const bloc = (champ, contenu) => {
  const o = typeof contenu === 'string' ? [...contenu].map((c) => c.charCodeAt(0)) : contenu;
  return [...varint(champ * 8 + 2), ...varint(o.length), ...o];
};
const aeroport = (champ, id) => bloc(champ, [...nombre(1, 1), ...bloc(2, id)]);

const trajet = (date, de, vers, vols = []) => bloc(3, [
  ...bloc(2, date),
  ...vols.flatMap((v) => {
    const [compagnie, numero] = v.numero.split(' ');
    return bloc(4, [...bloc(1, v.de), ...bloc(2, v.depart.slice(0, 10)), ...bloc(3, v.vers), ...bloc(5, compagnie), ...bloc(6, numero)]);
  }),
  ...de.flatMap((id) => aeroport(13, id)),
  ...vers.flatMap((id) => aeroport(14, id)),
]);

const precis = (v) => /^[A-Z0-9]{2} \d{1,4}$/.test(v.numero ?? '') && /^\d{4}-\d\d-\d\d/.test(v.depart ?? '') && v.de && v.vers;

// Retrouve un vol dans l'adresse de Filou : "#vol=miami.2027-07-17_2027-07-29.JU243-JU502".
export const codeVol = (vols) => (vols ?? []).map((v) => (v.numero ?? '').replace(/[^A-Z0-9]/g, '')).join('-');
export const adresseVol = (ville, cle, vols) => `#vol=${ville}.${cle}.${codeVol(vols)}`;
export function lireAdresse(hash) {
  const m = /^#vol=([a-z-]+)\.(\d{4}-\d\d-\d\d_\d{4}-\d\d-\d\d)\.([A-Z0-9-]*)$/.exec(hash);
  return m && { ville: m[1], cle: m[2], code: m[3] };
}

export function lienOffre({ vols, depart, retour, departs, arrivees, voyageurs = 1 }, secours = null) {
  if (!vols?.length || !vols.every(precis)) return secours;
  const octets = [
    ...nombre(1, 28), ...nombre(2, 2),
    ...trajet(depart, departs, arrivees, vols), ...trajet(retour, arrivees, departs),
    ...Array.from({ length: voyageurs }, () => nombre(8, 1)).flat(), // un adulte par répétition
    ...nombre(9, 1), // classe éco
    ...nombre(14, 1), ...bloc(16, [8, 255, 255, 255, 255, 255, 255, 255, 255, 255, 1]), // sans prix maximum
    ...nombre(19, 1), // aller-retour
  ];
  const tfs = btoa(String.fromCharCode(...octets)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `https://www.google.com/travel/flights/search?tfs=${tfs}&hl=fr&gl=fr&curr=EUR`;
}
