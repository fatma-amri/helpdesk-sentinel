# HelpDesk Sentinel — Frontend

Interface React du projet DevSecOps (ING-5-SSIR) : Fatma Amri, Omar Allagui, Hamdi Chouchen.

Stack : React 19 · Vite · TypeScript · Tailwind CSS 4 · Framer Motion · React Router · Lucide.

## Lancer

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # vérifie les types puis construit dans dist/
npm run lint
```

Par défaut l'app tourne avec des **données d'exemple** (`src/lib/mock.ts`), sans backend.
Connexion de démo : choisir Client, Agent ou Admin, puis n'importe quel mot de passe de 4 caractères ou plus.
Un mot de passe plus court simule un échec et affiche le compteur d'essais restants.

Pour brancher le backend Express : copier `.env.example` en `.env` et mettre `VITE_USE_MOCK=false`.
En développement, Vite redirige `/api` vers `http://localhost:3000` (voir `vite.config.ts`).

## Écrans

| Route | Rôle | Contenu | Lien avec les failles (v1) |
|---|---|---|---|
| `/connexion` | tous | Choix du rôle, alerte d'essais restants, parcours en 3 étapes | n°9 force brute |
| `/inscription` | public | Création de compte, jauge de mot de passe, réponse identique si l'e-mail existe | — |
| `/client` | client | Liste des tickets, détail, avancement, délai SLA, messages, pièce jointe vérifiée | n°2 XSS, n°3 IDOR |
| `/client/nouveau` | client | Formulaire, classement automatique, articles suggérés, fichier ou capture par URL | n°7 upload, n°12 SSRF |
| `/agent` | agent | Files, tickets triés par SLA, nouveau ticket en direct, coordonnées masquées + « Afficher » audité, note interne | n°1 injection SQL (recherche) |
| `/profil` | tous | Nom, mot de passe, notifications, sessions actives ; rôle en lecture seule | n°4 élévation de rôle |
| `/admin/securite` | admin | Pipeline (Semgrep, Trivy, Gitleaks, Checkov, ZAP), build bloqué, cluster K8s, détections 24 h, incident | — |
| `/admin/utilisateurs` | admin | Comptes, changement de rôle avec confirmation, blocage, compte piège | — |
| `/admin/audit` | admin | Journal filtrable, détail avec identifiant de corrélation et requête Loki, export CSV | — |
| page 403 / 404 | tous | Messages génériques, sans détail technique | n°11 mauvaise configuration |

## Structure

```
src/
├── App.tsx                 routes + garde par rôle
├── auth/AuthContext.tsx    profil affiché (le JWT reste dans un cookie httpOnly)
├── components/             AppHeader, composants d'interface (pilules, barre SLA, étapes…)
├── lib/
│   ├── api.ts              accès aux données (mock ou /api)
│   ├── mock.ts             données d'exemple
│   ├── format.ts           utilitaires (statuts, SLA, animations)
│   ├── routes.ts           page d'accueil de chaque rôle
│   └── types.ts            types partagés
└── pages/                  Login, client/, agent/, admin/
```

## Notes de sécurité (version v2-secured)

- Le rôle côté navigateur sert seulement à l'affichage : **les contrôles d'accès réels sont faits par l'API**.
- Aucun jeton dans `localStorage` : seul le profil affiché (nom, rôle) est gardé en `sessionStorage`.
- Les messages sont rendus en texte par React, sans `dangerouslySetInnerHTML`. La faille XSS volontaire sera ajoutée sur la branche `v1-vulnerable`.
- Les pièces jointes sont filtrées côté navigateur (PDF/PNG/JPG, 5 Mo). Le serveur doit refaire ces contrôles.
- Les messages d'erreur affichés restent génériques.
- Les animations respectent `prefers-reduced-motion`.
