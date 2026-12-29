# Filou

**Filou surveille les vols de Paris vers Miami, Los Angeles et Tokyo fin juillet, et prévient sur Discord quand un prix chute.**

[Voir le site](https://clemstrw-arch.github.io/filou/)

![Le site Filou : prix en grand, réglette et globe avec le trajet de l'avion](docs/apercu.png)

- **Trois villes suivies de près** : Miami, Los Angeles et Tokyo.
- **Une réglette du moins cher au plus rapide**, pour l'aller puis pour le retour : le prix, les dates et le trajet changent sous le doigt. Un voyage qui coûte plus de 100 € par heure gagnée, aller et retour ensemble, n'y figure pas.
- **Un globe interactif** qui montre le vrai trajet, à l'échelle : 1 seconde pour 3 heures de voyage, escales comprises.
- **Une grande photo de la ville**, avec l'heure en direct sur place.
- **Le détail de chaque vol** : horaires sur place et chez la personne qui regarde, escales, avion, place pour les jambes, Wi-Fi, CO₂, retards fréquents.
- **Calendrier des prix** par date de départ et nombre de nuits, avec un filtre pour les vols directs.
- **« J'achète ou j'attends ? »** : un avis pour chaque vol, selon ton seuil, le prix habituel et le temps qu'il reste.
- **Un duel entre deux villes**, au vol le moins cher ou au direct le moins cher : budget par personne (vol, valise, et hôtel ou Airbnb dans le quartier choisi), temps de trajet à l'aller ou au retour, comparaison au prix habituel. Le lien s'envoie pour faire voter ses amis.
- **Valise en soute** : le montant approximatif quand il est connu, et la page des tarifs de la compagnie.
- **Courbe du prix** des meilleures dates, sur deux mois.
- **Bons plans vers d'autres villes** au départ de Paris, aux mêmes dates.
- **Le vol retour** : horaires, escales et durée du retour compris dans le prix, et les retours plus rapides qui valent leur prix. Filou prévient si le retour est bien plus long que l'aller.
- **Lien direct vers l'offre** : Google Flights s'ouvre avec le vol aller déjà choisi, pour 1 à 9 voyageurs.
- **Envoi d'un vol à quelqu'un** : le lien rouvre ce vol précis sur Filou.
- **Alertes Discord** quand un prix passe sous le seuil choisi, et un point chaque dimanche.

Tout est gratuit : GitHub lance la recherche deux fois par jour et héberge le site. Les prix viennent de Google Flights, lus avec [SerpApi](https://serpapi.com).

## Comment ça marche

1. Le scan lit le quota SerpApi restant (250 recherches gratuites par mois) et n'en dépense qu'une part, pour tenir jusqu'au renouvellement.
2. Une fois par jour, il cherche les bons plans vers toutes les destinations.
3. Le reste va aux villes suivies : d'abord les dates idéales et le meilleur prix connu, revérifiés tous les deux jours, puis les vols de la réglette dont le retour manque, puis les dates vérifiées il y a le plus longtemps.

   Miami et Los Angeles partagent la même recherche. Une ville bien plus chère doit être cherchée seule : groupée, Google cache ses vols les moins chers. C'est le cas de Tokyo, qui a sa propre clé SerpApi et donc son propre quota.

4. Une fois par semaine, chaque ville est cherchée seule à ses meilleures dates : Google donne alors le prix habituel et deux mois d'historique.
5. Pour chaque vol de la réglette, il cherche les vols retour. Google ne les donne qu'à partir d'un aller trouvé à l'instant, avec une recherche de plus. Ils sont revérifiés si le prix change, ou après deux semaines.
6. Une fois par semaine, il relève le prix d'une nuit dans chaque quartier, aux dates idéales de la ville : hôtels 3 et 4 étoiles notés 4/5 ou plus, et logements Airbnb entiers notés 4,5/5 ou plus. Il garde un prix bas mais facile à trouver : un quart des logements sont moins chers. Comme les retours, ces recherches n'utilisent que ce que les vols n'utiliseront pas d'ici le renouvellement du quota.
7. Les prix sont enregistrés dans `site/data/deals.json`, et le site est remis en ligne.
8. Une alerte part si une ville suivie passe sous son seuil ou si une autre ville a une forte remise. Le prix compté est celui du retour le moins cher quand il est connu, car Google annonce parfois un prix qu'aucun retour ne permet. La même alerte ne revient pas avant 7 jours, sauf si le prix perd encore 10 €.
9. Le dimanche après-midi, un message résume la semaine : le meilleur vol de chaque ville, son évolution, l'avis de Filou, les bons plans ailleurs et les recherches restantes.

### L'avis de Filou

- **Achète** si le prix est sous ton seuil, sous le prix habituel de Google, ou si le départ est dans moins de 50 jours.
- **Achète** aussi entre 133 et 50 jours avant le départ, si le prix est dans la moitié basse des prix habituels.
- **Attends** dans les autres cas.

Ces 133 et 50 jours viennent des [conseils de Google Flights](https://9to5google.com/2026/10/05/google-flights-cheap-times/) pour les vols internationaux au départ des États-Unis. C'est un repère, pas une prédiction. Les règles sont dans `site/js/verdict.js`.

## Réglages

Tout se change dans [`config.json`](config.json) :

| Réglage               | Rôle                                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `departs`             | Codes des aéroports de départ                                                                                                           |
| `destinations`        | Villes suivies, avec leurs aéroports et leur `seuil` d'alerte en euros                                                                  |
| `tour`                | Villes cherchées ensemble, et dans quel ordre, avec la clé principale                                                                   |
| `cle`                 | Dans une ville : nom du secret qui contient sa propre clé SerpApi. Sans ce secret, la ville n'apparaît pas                              |
| `rechercheMaxParScan` | Recherches maximum par scan. Une ville avec sa propre clé peut avoir son propre maximum                                                 |
| `cleEnPlus`           | Clé SerpApi dont les recherches en trop servent aux vols retour et aux logements                                                        |
| `logement`            | Nombre de personnes qui partagent la chambre                                                                                            |
| `quartiers`           | Dans une ville : quartiers où chercher un logement, avec la latitude et la longitude de leur centre (et un `rayon` en km, 2 par défaut) |
| `fenetre`, `nuits`    | Période du voyage et durée sur place. Une ville peut avoir sa propre durée dans `destinations`                                          |
| `ideal`               | Dates vérifiées en priorité. Une ville peut avoir les siennes                                                                           |
| `remiseMin`           | Remise minimale, en %, pour les autres villes                                                                                           |
| `adultes`             | Nombre de voyageurs pour les prix et les alertes. Le compteur du site ne change que le lien vers l'offre                                |

## Installer sa propre version

1. Copier ce dépôt avec **Fork**, puis activer les actions dans l'onglet **Actions**.
2. Dans **Settings → Secrets and variables → Actions**, ajouter `SERPAPI_KEY` (clé d'un compte SerpApi gratuit), `DISCORD_WEBHOOK` (adresse d'un webhook Discord) et, pour suivre Tokyo, `SERPAPI_KEY_TOKYO`.
3. Dans **Settings → Pages**, choisir la source **GitHub Actions**.
4. Dans **Actions → Filou → Run workflow**, cocher l'alerte de test pour vérifier Discord, puis relancer sans la case pour un vrai scan. Le champ « Nombre de recherches » permet d'en faire plus d'un coup, par exemple 20 pour remplir le calendrier plus vite.

Les clés restent dans les secrets GitHub, jamais dans un fichier.

## Développer

Il faut Node.js 22 ou plus récent. Aucune dépendance à installer.

```bash
npm test
python3 -m http.server -d site
```

`npm run format` remet tout le code en forme avec Prettier.

| Où                 | Contenu                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `scan/scan.mjs`    | Point de départ : lit les fichiers, lance le scan, enregistre                                      |
| `scan/scanner.mjs` | Le déroulé d'un scan                                                                               |
| `scan/plan.mjs`    | Quelles dates chercher, et combien de recherches dépenser                                          |
| `scan/serpapi.mjs` | Lecture de Google Flights                                                                          |
| `scan/alertes.mjs` | Messages Discord                                                                                   |
| `site/js/app.js`   | Point de départ du site : charge les prix et met la page en route                                  |
| `site/js/etat.js`  | Ce que la page affiche en ce moment (ville, vol, dates)                                            |
| `site/js/`         | Un fichier par morceau de page : `reglette`, `detail`, `calendrier`, `achat`, `courbe`, `globe`... |
| `site/data/`       | Les prix, écrits par le scan                                                                       |
| `donnees/`         | Alertes et résumés déjà envoyés                                                                    |
| `test/`            | Tests, avec les réponses d'exemple de la documentation SerpApi                                     |

Le scan et le site partagent `dates`, `textes`, `choix`, `offre` et `verdict`, dans `site/js/`.

## Limites

- Un prix peut disparaître entre deux scans, surtout une erreur tarifaire.
- Le lien direct suit un format que Google n'a pas documenté. S'il change, il faudra corriger `site/js/offre.js`.
- GitHub lance parfois les scans avec du retard.
- La valise en soute n'est presque jamais comprise, et Google ne donne pas son prix sur ces vols. Les montants affichés ont été relevés en décembre 2026, dans `site/js/valise.js`.
- Les détails concernent le vol aller. Le retour se choisit sur Google Flights : le lire demanderait deux fois plus de recherches.

Polices : Gabarito et Figtree, sous [licence OFL](site/fonts/LICENCES.txt). Carte : Natural Earth. Aéroports : OurAirports. Les deux sont dans le domaine public. Photos, redimensionnées : [Miami](https://commons.wikimedia.org/wiki/File:Lifeguard_stand,_Miami_Beach.jpg) par Radomianin (CC BY-SA 4.0), [Los Angeles](https://commons.wikimedia.org/wiki/File:Hollywood_Sign.jpg) par Thomas Wolf, www.foto-tw.de (CC BY-SA 3.0) et [Tokyo](https://commons.wikimedia.org/wiki/File:Five-storied_pagoda_and_Sens%C5%8D-ji_H%C5%8Dz%C5%8Dmon_at_night,_Asakusa,_Tokyo,_2016.jpg) par DimiTalen (CC0). Filou n'est lié ni à Google, ni à SerpApi, ni aux compagnies citées.
