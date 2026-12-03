# 🏍️ MOTO//LIVE

Application web qui suit **en direct** le championnat du monde **MotoGP, Moto2 et Moto3** : classements, dernier podium, force des constructeurs, calendrier avec compte à rebours, **timing live rafraîchi toutes les 5 secondes** pendant les sessions et fil d'actu qui se remplit tout seul.

Conçue pour **Cloudflare Pages** : les dossiers `functions/` deviennent automatiquement de petites fonctions serveur qui interrogent les données MotoGP en temps réel. Aucun serveur à gérer, aucun build, plan gratuit suffisant.

## 🏆 Onglet Résultats

Tous les Grands Prix disputés de la saison, du plus récent au plus ancien, pour MotoGP, Moto2 et Moto3 :
- le vainqueur de chaque GP, et un résumé de la saison (GP disputés, nombre de vainqueurs différents, pilotes les plus victorieux)
- en touchant un GP : le **classement complet de la course** (temps, écarts, points, abandons), du **sprint** et des **qualifications**
- un **sélecteur de saison** pour remonter les années précédentes

Les résultats d'un GP terminé sont gardés en cache 24 h côté Cloudflare.

## 📱 Sur téléphone

Le site se transforme en vraie appli mobile :
- **barre de navigation en bas** : Accueil · Classement · Résultats · Calendrier · Actu (pastille rouge quand une session est en direct, compteur de nouveautés sur Actu)
- **tirer vers le bas** en haut de page pour actualiser
- **glisser à gauche / droite** sur le classement pour passer MotoGP → Moto2 → Moto3
- **toucher un pilote** pour voir son équipe, sa moto et ses écarts
- vibration à chaque nouvel événement (Android), alertes en haut de l'écran
- **installable** : sur iPhone *Partager → Sur l'écran d'accueil*, sur Android *menu ⋮ → Installer l'application*. Elle s'ouvre alors en plein écran, comme une appli, et reste consultable sans réseau (dernières données connues)

## ⚡ Comment le « live » fonctionne

```
Navigateur ──► /api/data  (Cloudflare Function, cache 60 s) ──► API MotoGP
           └─► /api/live  (Cloudflare Function, cache 5 s)  ──► live timing
           └─► data/data.json  (copie de secours si l'API ne répond pas)
```

| Situation | Rafraîchissement dans le navigateur |
|---|---|
| Hors week-end de course | données complètes toutes les 60 s |
| Week-end de course | données toutes les 30 s + vérification du live toutes les 20 s |
| **Session en piste** | **timing toutes les 5 s** |

Événements détectés et notifiés instantanément : début de session, **changement de leader en piste**, fin de session, victoire, nouveau leader du championnat, titre de champion. Le fil d'actu est conservé dans le navigateur, il s'enrichit au fil des visites.

## 🚀 Mise en ligne (GitHub + Cloudflare)

Le projet marche avec **les deux types de projets Cloudflare**.

### Option A : Cloudflare Workers (le choix par défaut de Cloudflare)
1. Envoie **tout le contenu** du dossier à la racine de ton dépôt GitHub.
2. Cloudflare : *Workers & Pages → Create → Import a repository* → choisis le dépôt.
3. Laisse les réglages par défaut : **Deploy command** `npx wrangler deploy`, pas de build command.
4. Site en ligne sur `https://moto-live.<ton-compte>.workers.dev`.

`wrangler.toml` + `worker.js` s'occupent de tout : `/api/*` → données en direct, le reste → fichiers du site.

### Option B : Cloudflare Pages
Onglet *Pages → Import an existing Git repository*, framework `None`, build command vide, output directory `/`. Les fichiers `functions/api/*` sont utilisés automatiquement.

### Vérifier que le live marche
Ouvre `https://<ton-site>/api/data` : tu dois voir du JSON avec la saison en cours. Si le site affiche « Hors ligne », la source MotoGP ne répond pas et le site affiche la copie de secours.

**Conseil :** branche un domaine perso (*Settings → Domains & Routes*). Le cache partagé de Cloudflare n'est actif que sur un domaine perso. Sur `workers.dev`, le Worker utilise sa propre mémoire, ce qui suffit pour un site perso.

## 🗂️ Structure

```
index.html, style.css, app.js     le site
worker.js                         point d'entrée Cloudflare Workers
functions/api/*.js                mêmes routes pour Cloudflare Pages
lib/handlers.js                   GET /api/data, /api/live, /api/season, /api/event
lib/motogp.js                     récupération et mise en forme des données
lib/cache.js                      cache Cloudflare + dernière version valide (24 h)
data/data.json                    copie de secours (classement final 2026 + calendrier 2027)
scripts/update.mjs                rafraîchit la copie de secours à la main
.github/workflows/update.yml      rafraîchit la copie de secours (bouton manuel)
wrangler.toml, .assetsignore, _headers   configuration Cloudflare
```

## 🧪 Tester en local

```bash
npx wrangler dev
```

Puis ouvre http://localhost:8788. Les fonctions `/api/*` tournent comme sur Cloudflare.
(Avec un simple `python3 -m http.server`, le site marche aussi mais en mode copie de secours.)

## ⚙️ Personnaliser

- **Fréquences** : constantes en haut de `app.js` (`LIVE_MS`, `POLL_MS`…) et durées de cache dans `functions/api/*.js`.
- **Couleurs** : variables CSS en haut de `style.css`, couleurs des marques dans `MAKERS` (`app.js`).

## ℹ️ Bon à savoir

- **Quota gratuit Cloudflare** : 100 000 appels de fonctions par jour. Pendant une session, un visiteur fait environ 12 appels par minute. C'est large pour un site perso. Si ton site devient très fréquenté, passe `LIVE_MS` à 10 s.
- **Pas de commits automatiques** : sur Cloudflare, chaque commit relance un déploiement (500 par mois en gratuit). Le workflow GitHub est donc manuel. Il ne sert qu'à rafraîchir la copie de secours de temps en temps.
- Les données viennent de l'API publique (non documentée) utilisée par motogp.com. Si elle change ou bloque les requêtes, le site sert la dernière version valide pendant 24 h, puis la copie de secours.
- Projet non officiel, sans lien avec Dorna Sports ou la FIM. MotoGP™ est une marque de Dorna.
