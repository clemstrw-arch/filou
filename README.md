# Filou

Filou surveille les vols Paris-Miami de fin juillet 2027 sur Google Flights et prévient sur Discord et par e-mail quand un prix chute. Projet perso, sans serveur à payer : GitHub lance le scan deux fois par jour et héberge le site.

## Mise en route

Les clés se rangent dans le dépôt, sous **Settings → Secrets and variables → Actions → New repository secret**. Ne les écris jamais dans un fichier ou une conversation.

1. **Prix.** Crée un compte gratuit sur <https://serpapi.com>, copie ta clé et enregistre-la sous le nom `SERPAPI_KEY`.
2. **Discord.** Sur un serveur à toi : Modifier le salon → Intégrations → Webhooks → Nouveau webhook → Copier l'URL. Enregistre-la sous le nom `DISCORD_WEBHOOK`.
3. **E-mail.** Avec Gmail et la validation en deux étapes active, crée un mot de passe d'application sur <https://myaccount.google.com/apppasswords>. Enregistre ton adresse sous `SMTP_USER` et ce mot de passe sous `SMTP_PASS`. Pour recevoir ailleurs, ajoute `EMAIL_TO`. Autre messagerie : `SMTP_HOST` et `SMTP_PORT` sont lus aussi, à ajouter dans `.github/workflows/filou.yml`.
4. **Site.** Settings → Pages → Source : **GitHub Actions**.
5. **Essai.** Actions → Filou → Run workflow. Coche « alerte de test » pour vérifier Discord et l'e-mail, puis relance sans la case pour le premier vrai scan.

## Ce que fait un scan

- Il lit le quota SerpApi restant (250 recherches gratuites par mois) et n'en dépense qu'une part, pour tenir jusqu'au renouvellement.
- Le premier scan du jour cherche les bons plans vers toutes les destinations.
- Le reste va à Miami (MIA) et Fort Lauderdale (FLL) : d'abord le 17 → 27 juillet, puis le meilleur prix connu, puis les dates vérifiées il y a le plus longtemps. Les 52 combinaisons passent en une dizaine de jours.
- Une alerte part si Miami est sous 550 € ou si une autre ville est à -40 % ou mieux. La même alerte ne revient pas avant 7 jours, sauf si le prix perd encore 10 €.

## Réglages

Tout est dans `config.json` : dates, durée, seuil, remise minimale, nombre d'adultes. Si `adultes` dépasse 1, vérifie sur Google Flights si le prix affiché est par personne ou au total.

## En local

```bash
npm ci
npm test
npm run exemple            # prix d'exemple pour le site
python3 -m http.server -d site
```

## Limites

- Un prix peut disparaître entre deux scans : une erreur tarifaire de quelques heures peut passer inaperçue.
- GitHub peut lancer les scans avec du retard.
- Le bagage en soute n'est pas toujours compris dans le prix.
