# 🏍️ MOTO//LIVE

Application web qui suit **en direct** le championnat du monde **MotoGP, Moto2 et Moto3** : classements, dernier podium, force des constructeurs, calendrier avec compte à rebours, **timing live rafraîchi toutes les 5 secondes** pendant les sessions et fil d'actu qui se remplit tout seul.

Conçue pour **Cloudflare Workers** : `worker.js` sert le site (dossier `public/`) et une petite API (`/api/*`) qui va chercher les données MotoGP. Aucun serveur à gérer, plan gratuit suffisant.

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

## ⚡ D'où viennent les données

```
Navigateur ─► Worker Cloudflare /api/*
                 ├─ 1. API MotoGP en direct (timing toutes les 5 s)
                 └─ 2. si refusée : branche GitHub « data » (mise à jour toutes les 10 min)
             └─► public/data/data.json (copie de secours ultime)
```

La source MotoGP (hébergée chez Amazon CloudFront) peut **refuser les serveurs de Cloudflare** (erreur 403). Dans ce cas, une **GitHub Action** récupère les données depuis les serveurs de GitHub toutes les 10 minutes. Elle les dépose dans la branche `data` du dépôt (la branche `main` n'est jamais touchée), et le Worker les lit automatiquement. L'indicateur en haut à droite affiche alors « Relais GitHub » au lieu de « Live ».

**Diagnostic :** `https://<ton-site>/api/debug` montre si la source accepte Cloudflare et si le relais GitHub est à jour.

## 🚀 Mise en ligne (GitHub + Cloudflare Workers)

1. **Envoyer les fichiers** du zip dans le dépôt : `public/`, `lib/`, `functions/`, `scripts/`, `worker.js`, `wrangler.toml`, `README.md`.
2. **Créer la tâche GitHub** (l'envoi par le site GitHub ignore les dossiers qui commencent par un point) :
   *Add file → Create new file* → nom : `.github/workflows/update.yml` → colle le contenu de `scripts/workflow-github.yml` → *Commit changes*.
3. **Autoriser la tâche à écrire** : *Settings → Actions → General → Workflow permissions → Read and write permissions → Save*.
4. **Lancer une première fois** : onglet *Actions* → « Donnees MotoGP (secours) » → *Run workflow*. Ensuite, elle tourne toute seule toutes les 10 min.
5. **Cloudflare** : *Worker → Settings → Build → Branch control* → désactive les builds des branches autres que `main` (sinon chaque mise à jour de la branche `data` lance un build pour rien).

Le dépôt utilisé pour le relais est indiqué dans `wrangler.toml` (`DATA_REPO`). Il doit être **public**.

## 🗂️ Structure

```
public/                           le site (index.html, style.css, app.js, icônes…)
worker.js                         point d'entrée Cloudflare Workers
functions/api/*.js                mêmes routes pour Cloudflare Pages
lib/handlers.js                   GET /api/data, /api/live, /api/season, /api/event
lib/motogp.js                     récupération et mise en forme des données
lib/cache.js                      cache Cloudflare + dernière version valide (24 h)
public/data/data.json             copie de secours ultime (2026 + calendrier 2027)
scripts/build-data.mjs            génère la branche data (lancé par la GitHub Action)
scripts/workflow-github.yml       copie de la GitHub Action, à coller dans .github/workflows/
wrangler.toml, public/_headers    configuration Cloudflare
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
- Les données viennent de l'API publique (non documentée) utilisée par motogp.com. Si elle change ou bloque les requêtes, le site sert la dernière version valide pendant 24 h, puis la copie de secours.
- Projet non officiel, sans lien avec Dorna Sports ou la FIM. MotoGP™ est une marque de Dorna.
