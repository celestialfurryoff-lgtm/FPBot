# Mochi 🐾

Mochi est un bot Discord furry **privé**, avec un dashboard web réservé à **un seul serveur**. Identité temporaire, pensée pour être remplacée plus tard : le code, la base et les réglages sont déjà en place.

- **Accueil animé** : un GIF de patpat est généré à la volée avec l'avatar du nouveau membre (patte ou main classique, cœurs, vitesse).
- **`/patpat`** : la même animation à la demande, dans le serveur **ou en message privé**, avec des variantes de textes.
- **8 jeux** jouables dans Discord avec boutons, menus, modales, chronos et classement : échecs, Puissance 4, bataille navale, Mastermind, Memory, Mot mystère, Quiz, Petit Bac.
- **Annonces** : éditeur d'embeds complet, modèles réutilisables, programmation, test, boutons de lien.
- **Événements Discord** : publication automatique à la création, la modification et le lancement d'un événement.
- **Dashboard privé** : OAuth2 Discord, permissions vérifiées, verrouillé sur le serveur défini par `GUILD_ID`, aperçu réel du rendu.

Pas de landing publique, pas de sélecteur de serveurs, pas d'invitation depuis le dashboard. Pas de modération, pas de niveaux, pas de 8ball.

---

## 1. Stack et organisation

| Partie | Technologie |
| --- | --- |
| Bot | Node.js 24, TypeScript, discord.js 14 |
| API dashboard | Express 4, sessions serveur, OAuth2 Discord |
| Dashboard | React 19, Vite 6, React Router 7, CSS maison |
| Base de données | SQLite via `node:sqlite` (aucune compilation native) |
| GIF | `sharp` + `gifenc` (rendu image par image, cache mémoire) |
| Build | esbuild (bot/API) + Vite (web) |

```
apps/
  bot/            commandes, événements, jeux, accueil, annonces, serveur interne
    assets/       sprites d'animation (main classique transparente)
  api/            OAuth Discord, sessions, routes du dashboard, proxy vers le bot
  web/            dashboard React privé (connexion, accueil, annonces, jeux, réglages)
packages/
  db/             schéma SQLite et accès aux données (sans ORM)
  shared/         types, constantes et textes communs
scripts/
  build.mjs       build de production
  patpat-preview.ts
data/             base SQLite et fichiers locaux (ignoré par git)
```

Le bot et l'API tournent dans **deux processus séparés** et partagent la même base SQLite (WAL + `busy_timeout`). Le bot expose une petite API HTTP locale (`127.0.0.1:3002`) protégée par `INTERNAL_TOKEN`, utilisée par le dashboard pour envoyer un test, lister les salons ou générer un aperçu. Rien de cela n'est exposé à l'extérieur.

Le dashboard et les commandes sont verrouillés sur `GUILD_ID`. Le bot refuse les nouvelles invitations sur un autre serveur ; les commandes ne sont enregistrées que sur le serveur configuré.

---

## 2. Prérequis

- **Node.js 24 ou plus** (`node -v`). `node:sqlite` est utilisé nativement.
- Un compte Discord et **ton serveur unique**.
- Git Bash / un terminal POSIX sous Windows, ou bash sous Linux/macOS.
- Pour la musique : **yt-dlp** et **ffmpeg** (voir « Musique (yt-dlp) » à la section 6).

---

## 3. Démarrage rapide

```bash
npm install
cp .env.example .env
# remplis .env (voir sections 4 et 5), dont GUILD_ID
npm run db:migrate
npm run dev
```

Puis ouvre **http://localhost:5173** (ou l'URL exacte affichée par Vite). Tu arrives sur une page de connexion privée, pas sur une landing publique.

Pour arrêter : `Ctrl+C` dans le terminal.

> Les URLs doivent être cohérentes entre elles. Si tu ouvres le dashboard sur `http://127.0.0.1:5173`, utilise aussi `127.0.0.1` dans `PUBLIC_URL`, `WEB_ORIGIN`, `DISCORD_REDIRECT_URI` et `DASHBOARD_URL`. Les deux variantes loopback sont acceptées pour les requêtes du dashboard, mais l'URL de redirection OAuth doit correspondre **exactement** à celle enregistrée dans le portail Discord.

---

## 4. Créer l'application Discord

1. Va sur <https://discord.com/developers/applications> → **New Application**.
2. **General Information** : copie l'**Application ID** → `DISCORD_CLIENT_ID`.
3. **OAuth2** : copie le **Client Secret** → `DISCORD_CLIENT_SECRET`.
4. Dans **OAuth2 → Redirects**, ajoute exactement :
   ```
   http://localhost:3001/api/auth/discord/callback
   ```
   (ou la valeur de `DISCORD_REDIRECT_URI` / `PUBLIC_URL` si tu utilises un domaine).
5. **Bot** : clique sur **Reset Token** et copie le jeton → `DISCORD_BOT_TOKEN`.
6. Toujours dans **Bot → Privileged Gateway Intents**, active **Server Members Intent**.
   - Il est indispensable pour les arrivées, les MP de bienvenue et le comptage des membres.
   - **Message Content** et **Presence** ne sont pas nécessaires.
       - Les intents des événements planifiés (`GuildScheduledEvents`) et des états vocaux (`GuildVoiceStates`, indispensable pour `/join` et `/play`) sont demandés par le code et ne nécessitent pas de case supplémentaire.
7. Récupère l'identifiant de ton serveur : dans Discord, active **Paramètres → Avancés → Mode développeur**, puis clic droit sur le serveur → **Copier l'identifiant du serveur**. Mets-le dans `GUILD_ID`.
8. **Installation / OAuth2 URL Generator** :
   - Scopes : `bot` et `applications.commands`.
   - Permissions utilisées par Mochi : Voir les salons, Envoyer des messages, Intégrer des liens, Joindre des fichiers, Lire l'historique, Utiliser des emojis externes, Mentionner tout le monde, Gérer les pseudos, Se connecter et Parler (`137874432`).
   - Invite le bot **une seule fois** sur ton serveur avec cette URL, en remplaçant les deux identifiants :
     ```
     https://discord.com/oauth2/authorize?client_id=TON_CLIENT_ID&permissions=137874432&scope=bot%20applications.commands&guild_id=TON_GUILD_ID&disable_guild_select=true
     ```
9. Démarre l'application. Le dashboard ne fonctionne que si le bot est présent sur le serveur `GUILD_ID` et si tu peux le gérer.

### Commandes

Les commandes sont enregistrées **directement sur le serveur configuré**, pas globalement. Elles sont donc disponibles immédiatement, sans attendre la propagation globale.

---

## 5. Variables d'environnement

Copie `.env.example` vers `.env` et complète :

| Variable | Rôle |
| --- | --- |
| `NODE_ENV` | `development` ou `production`. |
| `PORT` | Port de l'API dashboard (défaut `3001`). |
| `HOST` | Interface d'écoute de l'API (défaut `127.0.0.1`). |
| `PUBLIC_URL` | URL publique de l'API (utilisée pour le cookie sécurisé et l'URL de redirection par défaut). |
| `WEB_ORIGIN` | URL du dashboard en développement (`http://localhost:5173`), en production (même origine que `PUBLIC_URL`) ou sur Vercel (`https://…vercel.app`). |
| `VITE_API_URL` | *Côté build du dashboard uniquement.* Base absolue de l'API quand le site est hébergé ailleurs (Vercel). Vide = `/api` en même origine. |
| `DATABASE_PATH` | Fichier SQLite partagé par le bot et l'API (défaut `./data/mochi.db`). |
| `DISCORD_CLIENT_ID` | Application ID. |
| `DISCORD_CLIENT_SECRET` | Client Secret OAuth2. **Jamais côté navigateur.** |
| `DISCORD_BOT_TOKEN` | Jeton du bot. **Jamais côté navigateur.** |
| `DISCORD_REDIRECT_URI` | Doit être identique à l'URL enregistrée dans le portail. |
| `GUILD_ID` | **Obligatoire.** Identifiant du serveur unique. Verrouille le dashboard et les commandes. |
| `SESSION_SECRET` | Chaîne aléatoire longue, utilisée pour signer le state OAuth. |
| `INTERNAL_TOKEN` | Jeton partagé bot ↔ API, sur la boucle locale uniquement. |
| `INTERNAL_PORT` | Port du serveur interne du bot (défaut `3002`). |
| `BOT_INTERNAL_URL` | *Optionnel.* Base URL du serveur interne du bot (défaut `http://127.0.0.1:$INTERNAL_PORT`) — à renseigner si l'API tourne ailleurs que sur la machine du bot. |
| `BOT_NAME` | Nom affiché dans les embeds et messages du bot. |
| `DASHBOARD_URL` | URL utilisée par le bouton « Ouvrir le dashboard » de la commande `/aide`. |
| `YTDLP_PATH` | *Optionnel.* Chemin du binaire yt-dlp. Par défaut `data/bin/yt-dlp(.exe)` s'il existe, sinon le `PATH`. |
| `FFMPEG_PATH` | *Optionnel.* Chemin absolu de ffmpeg. Par défaut, recherché dans le `PATH`. |
| `RESTART_SENTINEL` | *Optionnel.* Fichier sentinelle du redémarrage (défaut `data/.bot-restart`). |

Générer un secret :

```bash
openssl rand -hex 32
# ou
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Le fichier `.env` est ignoré par git. Ne le commit jamais.

---

## 6. Commandes Discord

| Commande | Description |
| --- | --- |
| `/ping` | Répond `Pong :3` avec la latence en petit. |
| `/patpat [membre] [message]` | Envoie un GIF de patpat personnalisé. Fonctionne aussi en MP. |
| `/echecs adversaire:@membre` | Partie d'échecs complète (coups légaux, promotion, nulle, abandon). |
| `/puissance4 adversaire:@membre` | Puissance 4 avec grille à boutons. |
| `/bataille adversaire:@membre` | Bataille navale : placement des flottes puis tirs. |
| `/mastermind` | Devine une combinaison de quatre couleurs. |
| `/memory` | Retrouve les paires de cartes. |
| `/motmystere` | Mot français de cinq lettres, indices lettre par lettre. |
| `/quiz` | Quiz multijoueur avec classement et bonus de rapidité. |
| `/petitbac` | Petit Bac multijoueur, catégories et lettre imposée. |
| `/classement [jeu]` | Palmarès du serveur : global, ou victoires/parties pour un jeu. |
| `/join` | Rejoint ton salon vocal (déconnexion après 3 min sans lecture). |
| `/play recherche:<titre>` | Cherche sur YouTube, télécharge via yt-dlp et joue le morceau. |
| `/pause` | Met la lecture en pause ou la reprend. |
| `/next` / `/previous` | Piste suivante / précédente. |
| `/jeux` | Liste les jeux activés et leurs commandes. |
| `/annuler` | Annule la partie en cours dans le salon. |
| `/aide` | Récapitulatif et lien vers le dashboard. |
| Menu contextuel **Applications → Patpat** | Patpat directement sur un membre. |

Les jeux solo se lancent immédiatement. Les duels envoient une invitation à l'adversaire (2 minutes pour accepter). Les jeux multijoueurs (`/quiz`, `/petitbac`) ouvrent un lobby avec un bouton « Rejoindre », puis l'hôte lance la partie.

**Une partie maximum par salon**, mais autant de parties simultanées que de salons. Les parties sont persistées dans `active_games` (avec leur état JSON), les scores dans `game_results` et `member_stats`.

### Musique (yt-dlp)

`/join`, `/play`, `/pause`, `/next` et `/previous` demandent d'être dans un salon vocal. Le bot rejoint le vocal, télécharge l'audio en MP3, le joue et se déconnecte après 3 minutes sans lecture (réglable dans l'onglet Musique). Il lui faut les permissions **Se connecter** et **Parler** dans le salon.

Prérequis sur la machine du bot :

```bash
# yt-dlp : dans le PATH, ou dans data/bin/yt-dlp.exe (détecté automatiquement)
winget install yt-dlp
# ffmpeg : dans le PATH (conversion audio). `ffmpeg -version` doit répondre.
```

`YTDLP_PATH` et `FFMPEG_PATH` permettent de forcer les chemins. Les fichiers sont téléchargés dans `data/music` et supprimés quand le bot quitte le vocal. Chaque `/play` est journalisé dans l'onglet Musique avec son statut : **Trouvée** (nom exact), **Adaptée** (premier résultat quand aucun nom ne correspond) ou **Non trouvée** (aucun résultat ou erreur de téléchargement, le détail est affiché).

### Réglages disponibles dans le dashboard

- Chaque jeu peut être activé/désactivé.
- Chrono par tour (0 = aucun). Les jeux solo n'utilisent pas de chrono.
- Nombre de questions du quiz, manches du Petit Bac, essais du Mot mystère et du Mastermind, paires du Memory.

---

## 7. Dashboard privé

### Connexion
- Une seule page de connexion, sans landing marketing ni liste de serveurs.
- OAuth2 `identify guilds`, state signé (HMAC) + cookie double-submit.
- Session httpOnly stockée en base, jeton haché en SHA-256, 7 jours, rafraîchissement du token Discord.
- Après connexion, l'utilisateur arrive directement sur le dashboard du serveur `GUILD_ID`.
- Seuls le propriétaire, un administrateur ou un membre avec « Gérer le serveur » peuvent entrer.
- Chaque route revérifie la permission et refuse tout autre `guildId` que celui configuré.
- Les mutations vérifient l'origine de la requête (protection CSRF de base).

### Accueil
État du bot, membres du serveur, parties jouées et en cours, patpats distribués, annonces programmées, classement, dernières parties et journal d'activité.

### Bienvenue & patpat
Salon d'accueil, activation, texte avec variables `{user}`, `{username}`, `{server}`, `{count}`, copie en MP, style d'animation (patte / main classique), vitesse, cœurs, anti-spam. La main classique utilise le GIF transparent `apps/bot/assets/petpet-hand.gif` ; l'animation est rendue sur fond transparent et l'avatar est compressé à chaque contact. L'aperçu est un **vrai GIF généré avec ton avatar** par le bot ; le bouton « Tester l'envoi » publie un message réel dans le salon.

### Annonces
Éditeur d'embed avec titre, description, couleur, image, miniature, auteur, pied de page et icône, champs, mention (`@here`/`@everyone`), horodatage, jusqu'à 10 boutons de lien. Aperçu Discord en direct, sauvegarde de plusieurs modèles, test immédiat, publication immédiate ou programmée. La file d'envoi affiche les statuts (`pending`, `sent`, `failed`, `canceled`) et permet d'annuler une annonce en attente.

Les annonces programmées sont traitées par le bot toutes les 20 secondes. **Le bot doit tourner** pour qu'elles partent.

### Jeux & scores
Activation par jeu, chronos, options, classement (parties, victoires, patpats reçus, points quiz), **palmarès par jeu** (victoires / parties de chacun), répartition des parties et journal des dernières parties. La commande `/classement` donne le même palmarès directement dans Discord.

### Présence & planning
Rich presence complète : statut (en ligne / inactif / ne pas déranger / invisible), type d'activité (statut perso, joue, écoute, regarde, participe), nom, détails, texte perso, lien, grande et petite image avec leurs textes de survol. Un **emploi du temps hebdomadaire** (7 jours, créneaux horaires) remplace la présence de base pendant les plages définies ; les créneaux désactivés sont ignorés et deux créneaux ne peuvent pas se chevaucher sur un même jour. Le bot applique le créneau courant toutes les 20 secondes et immédiatement après l'enregistrement.

### Musique
Journal des `/play` (qui, quelle recherche, statut de recherche, résultat avec lien et durée), compteurs trouvée / adaptée / non trouvée, état du lecteur (connecté, en lecture, en pause, file d'attente) et réglages : activation des commandes et délai de déconnexion pour inactivité.

### Ops & sauvegardes
Redémarrage planifié (liste d'heures `HH:MM`) et bouton de redémarrage immédiat ; sauvegardes planifiées ou manuelles de la base (`VACUUM INTO`, donc cohérentes bot allumé), rétention en nombre de fichiers et liste des copies présentes dans `data/backups`.

### Réglages
Surnom du bot sur le serveur, couleur des embeds, signature, variantes de `/patpat`, salon des annonces et des événements, activation des annonces d'événements, texte d'annonce d'événement avec `{event}`, `{date}`, `{link}`, `{server}`.

---

## 8. Événements Discord

Quand un événement planifié est créé, modifié, lancé ou supprimé, le bot publie un embed dans le salon des événements (ou celui des annonces s'il n'est pas défini). L'embed contient le nom, la description, la date, le lieu, l'image de couverture et un bouton vers l'événement. Un message d'introduction personnalisable est envoyé au-dessus. Tout est désactivable depuis les réglages.

---

## 9. Scripts

| Commande | Effet |
| --- | --- |
| `npm run dev` | API + bot + dashboard en mode développement (rechargement auto du bot par le superviseur, tsx watch pour l'API, Vite). |
| `npm run start:bot` / `dev:bot` | Le bot passe par `scripts/bot-runner.mjs`, le superviseur qui applique les redémarrages et relance le bot. |
| `npm run dev:api` / `dev:bot` / `dev:web` | Démarre une seule partie. |
| `npm run typecheck` | Vérifie TypeScript sur tout le monorepo. |
| `npm run db:migrate` | Crée les tables et les réglages par défaut si nécessaire. |
| `npm run patpat:preview` | Génère `data/patpat-preview-hand.gif` (main classique) ; `npm run patpat:preview paw` génère la version patte. |
| `npm run build` | Bundle bot + API et build du dashboard. |
| `npm start` | Démarre l'API et le bot depuis les builds (sert aussi le dashboard). |

En développement, le dashboard tourne sur Vite (`5173`) et proxy `/api` vers `3001`. En production, l'API sert directement `apps/web/dist` : un seul port suffit.

Le bot est lancé par un superviseur (`scripts/bot-runner.mjs`). C'est lui qui relance le bot quand `data/.bot-restart` apparaît (bouton du dashboard ou heure planifiée), qui le redémarre s'il s'arrête seul ou si son serveur interne ne répond plus, et qui surveille lui-même `apps/bot/src`, `packages/shared/src` et `packages/db/src` en dev. Il n'utilise **pas** `tsx watch` : sous `concurrently`, cet enfant ne démarre pas, ce qui laissait un bot silencieusement mort.

Toute la sortie du bot est recopiée dans `data/bot.log` (rotation à 5 Mo). Si le port interne (`3002`) est déjà pris au démarrage, le superviseur l'annonce avec le PID fautif et attend qu'il se libère au lieu de lancer un bot condamné.

---

## 10. Production

```bash
npm ci
npm run build
npm run db:migrate
npm prune --omit=dev
NODE_ENV=production
PUBLIC_URL=https://bot.example.com
WEB_ORIGIN=https://bot.example.com
DISCORD_REDIRECT_URI=https://bot.example.com/api/auth/discord/callback
GUILD_ID=ton_identifiant_de_serveur
npm start
```

- Ajoute l'URL de redirection HTTPS dans le portail Discord.
- Place l'application derrière un reverse proxy HTTPS (nginx, Caddy, etc.). Le cookie de session devient `Secure` automatiquement si `PUBLIC_URL` commence par `https://`.
- Le bot et l'API doivent avoir accès au **même fichier** `DATABASE_PATH`.
- Sauvegarde : copie `data/mochi.db` (et idéalement les fichiers `-wal`/`-shm` après arrêt) ou utilise la commande de sauvegarde SQLite. Le dossier `data/` est ignoré par git.
- N'expose **jamais** `INTERNAL_PORT` (3002) sur Internet : il doit rester sur `127.0.0.1`.
- Les commandes sont enregistrées sur le serveur configuré au démarrage ; pas de propagation globale à attendre.

### Héberger sur Vercel

Le déploiement actif est **web seul** : le dashboard statique sur Vercel, l'API et le bot sur ta machine derrière un tunnel HTTPS.

`vercel.json` (racine) déclare un unique [service](https://vercel.com/docs/services) `web` : racine `apps/web`, build `npm run build:web` → `apps/web/dist`, fallback SPA vers `index.html`.

1. Expose l'API en HTTPS (Cloudflare Tunnel, ngrok…) : `PUBLIC_URL=https://api.exemple.dev`.
2. Sur Vercel, ajoute `VITE_API_URL=https://api.exemple.dev` (relue au build : redéploie si elle change).
3. Côté serveur, dans `.env` :

   ```bash
   WEB_ORIGIN=https://mochi.vercel.app
   PUBLIC_URL=https://api.exemple.dev
   DISCORD_REDIRECT_URI=https://api.exemple.dev/api/auth/discord/callback
   ```

   Ajoute cette URL de redirection dans le portail Discord, puis redémarre l'API.
4. Ouvre le site Vercel et connecte-toi depuis « Se connecter avec Discord ».

Le dashboard appelle `${VITE_API_URL}/api/…` ; site et API étant sur deux domaines, l'API passe automatiquement les cookies en `SameSite=None; Secure` et n'autorise le CORS que pour `WEB_ORIGIN` et `PUBLIC_URL`.

#### Si un jour l'API est portable sur Vercel

Le service `api` est déjà prêt côté code : bundle autonome `node scripts/build-api.mjs` → `apps/api/dist/server.mjs`, écoute coupée quand `VERCEL=1`, et `BOT_INTERNAL_URL` pour joindre le bot. Pour l'activer, ajoute dans `services` :

```json
"api": {
  "root": "apps/api",
  "framework": "express",
  "installCommand": "cd ../.. && npm ci",
  "buildCommand": "cd ../.. && node scripts/build-api.mjs",
  "entrypoint": "dist/server.mjs"
}
```

puis, **avant** la règle `/(.*)`, une rewrite `{ "source": "/api/(.*)", "destination": { "service": "api" } }`. Un service reçoit le chemin d'origine (`/api/me` reste `/api/me`), donc aucune route Express à réécrire, et aucun binding n'est nécessaire : le front est statique et le bot n'est pas un service Vercel.

Blocages restants pour l'API en hébergé : `packages/db` écrit dans un fichier SQLite (le disque d'une fonction est éphémère et non partagé) et le bot n'est joignable qu'à travers `BOT_INTERNAL_URL`. En local, `vercel dev` lance les services ensemble ; `npm run dev` reste le mode habituel.

---

## 11. Personnaliser l'identité

L'identité actuelle (« Mochi », mascotte crème/rose, palette pastel) est un placeholder assumé.

1. **Nom côté bot** : `BOT_NAME` dans `.env` (embeds, messages, footer).
2. **Nom/logo du dashboard** : textes dans `apps/web/src/components/Logo.tsx`, `apps/web/src/pages/Login.tsx`, `apps/web/src/pages/GuildLayout.tsx` et le titre dans `apps/web/index.html`.
3. **Mascotte** : remplace `apps/web/public/mascot.png` (carré, fond transparent ou crème).
4. **Couleurs** : variables CSS et classes dans `apps/web/src/styles.css` ; couleur par défaut des embeds dans `packages/shared/src/index.ts` (`DEFAULT_ACCENT`) et réglages du serveur depuis le dashboard.
5. **Textes par défaut** : `packages/shared/src/index.ts` (`DEFAULT_WELCOME_MESSAGE`, `DEFAULT_PATPAT_RESPONSES`, `DEFAULT_EVENT_MESSAGE`).
6. **Avatar/nom Discord** : se modifient dans le portail développeur (Bot → username/avatar), sans toucher au code.
7. **Logo du bot dans les embeds** : `apps/bot/src/lib/ui.ts` (footer/auteur).

---

## 12. Sécurité

- Aucun token Discord, secret OAuth ou jeton interne n'est envoyé au navigateur.
- Les sessions sont des jetons aléatoires de 256 bits, stockés **hachés** en base, dans un cookie `httpOnly` / `SameSite=Lax` (et `Secure` en HTTPS).
- Le state OAuth est signé avec `SESSION_SECRET` et comparé au cookie.
- Le `guildId` des routes est comparé à `GUILD_ID` ; une URL forgée vers un autre serveur est refusée.
- Les permissions Discord sont revérifiées côté serveur, pas seulement dans l'interface.
- Les mutations vérifient l'origine ; les réponses personnalisées ne sont pas mises en cache.
- Le serveur interne du bot écoute uniquement sur `127.0.0.1` et exige `x-internal-token` (comparaison à temps constant).
- Les URLs d'images sont limitées à HTTP(S) et les limites Discord sont appliquées avant l'envoi.

---

## 13. Limites connues

- **Un seul serveur** : le dashboard n'a ni landing publique ni sélecteur de serveurs. Le bot refuse les nouvelles invitations ailleurs et n'enregistre ses commandes que sur `GUILD_ID`.
- **Pas d'upload de fichiers** pour les images d'annonces : ce sont des URLs HTTP(S). Le dashboard ne stocke pas d'images.
- **OAuth et commandes réelles** nécessitent tes propres identifiants Discord ; sans eux, seul le frontend et les routes non authentifiées sont testables.
- **Le bot doit être en ligne** pour envoyer un test, générer l'aperçu du patpat et traiter la file d'annonces. Le dashboard indique l'état du bot.
- **Une partie par salon**. Les parties en cours sont persistées, mais les chronos en mémoire repartent après un redémarrage du bot ; les parties peuvent alors être annulées avec `/annuler`.
- **Redémarrage planifié** : il faut le superviseur (`npm run dev` / `npm run start`). Lancé directement avec `tsx apps/bot/src/index.ts`, le bot s'arrête sans revenir.
- **Musique** : dépend de yt-dlp et de YouTube. Un changement côté YouTube peut casser les téléchargements jusqu'à une mise à jour de yt-dlp ; le journal de l'onglet Musique affiche alors « Non trouvée » avec le message d'erreur.
- **Les salons forum** ne sont pas proposés : un message simple ne peut pas y être envoyé sans créer de fil.
- Le mode production suppose un reverse proxy pour HTTPS ; l'application ne gère pas elle-même les certificats.

---

## 14. Dépannage

| Problème | Piste |
| --- | --- |
| `Variable d'environnement manquante` | `.env` absent ou incomplet ; compare avec `.env.example`, notamment `GUILD_ID`. |
| `redirect_uri` / OAuth invalide | L'URL dans le portail doit être **exactement** `DISCORD_REDIRECT_URI`. |
| `ECONNREFUSED 127.0.0.1:3001` / erreur 500 au clic sur connexion | L'API n'écoute pas sur `3001`. Vérifie `PORT` dans `.env` (laisse-le vide ou mets `3001`) puis redémarre `npm run dev`. |
| « Tu n'as pas accès au dashboard » | Tu n'es pas propriétaire/admin sur `GUILD_ID`, ou tu es connecté avec le mauvais compte Discord. |
| « Mochi n'est pas présent sur le serveur configuré » | Invite le bot sur `GUILD_ID`, puis reconnecte-toi. |
| `/ping` inconnu | Vérifie que le bot est sur `GUILD_ID` ; les commandes y sont enregistrées au démarrage. |
| Pas de message de bienvenue | Intent **Server Members** désactivé, salon non configuré, ou permission d'écriture manquante. |
| Aperçu GIF indisponible | Le bot n'est pas démarré (le dashboard passe par son serveur interne). |
| `SQLITE_BUSY` | Vérifie que bot et API utilisent le même fichier et que le dossier est accessible en écriture. |
| Port déjà utilisé | Un ancien processus tourne sur `3001`, `3002` ou `5173`. Le superviseur affiche `port 3002 déjà utilisé par le processus <pid> — arrête cet ancien bot (taskkill /PID <pid> /T /F)`. Sous Git Bash, `$!` n'est pas le PID Windows : utilise le PID donné par `netstat -ano` ou ce message. |
| « Le bot ne démarre plus » | Regarde `data/bot.log` (toute la sortie du bot y est copiée) et la sortie `[bot]` de `npm run dev`. Le superviseur relance automatiquement après 3 s, et au bout de 60 s si le port `3002` ne s'ouvre jamais. |
| Les annonces programmées ne partent pas | Le bot est hors ligne ou le salon n'existe plus ; regarde la file d'envoi et les logs. |
| `/play` répond « Non trouvée » | Vérifie `data/bin/yt-dlp.exe` (ou `YTDLP_PATH`) et que `ffmpeg -version` répond. Le détail de l'erreur est dans l'onglet Musique. |
| Le bot ne revient pas après un redémarrage | Il a été lancé sans le superviseur. Utilise `npm run dev` ou `npm run start`. |
| La présence ne change pas | L'onglet Présence est désactivé, aucun créneau ne couvre l'heure actuelle, ou le bot est hors ligne. L'application se fait sous 20 s. |

---

## 15. Vérifications effectuées

- `npm run typecheck` : aucune erreur TypeScript.
- `npm run build` : bot, API et dashboard compilés.
- `npm audit --omit=dev` : 0 vulnérabilité de production.
- Migration et couche SQLite : configuration, salons, modèles, file d'annonces, parties, résultats, classements, patpats, sessions et statut.
- API compilée : `/api/health`, `/api/me` (401 sans session), redirection OAuth, state signé, rejet d'origine étrangère et service du dashboard.
- Dashboard : la page de connexion privée se charge sans erreur runtime ; les 401 en console sont les vérifications de session attendues.
- Présence : enregistrement de créneaux, résolution du créneau actif (dans/hors plage, créneau désactivé) et repli sur la présence de base, vérifiés sur une base temporaire.
- Ops : `VACUUM INTO` produit bien une copie non vide de la base ; les heures et la rétention sont enregistrées.
- Musique : recherche yt-dlp réelle (`ytsearch8:`), choix exact/adapté, téléchargement MP3 et conversion ffmpeg vérifiés sur une piste courte ; journal, compteurs et filtre lus depuis la base.
- Palmarès : agrégation victoires/parties par jeu vérifiée sur des résultats insérés en base.

Les parcours authentifiés (connexion Discord réelle, chargement des onglets dans le navigateur, connexion vocale et lecture audio dans Discord, redémarrage effectif par le superviseur) n'ont pas pu être exécutés sans identifiants Discord ni client vocal. Ils sont à valider avec ton `.env` et ton serveur.
