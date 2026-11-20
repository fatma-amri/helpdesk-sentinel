# HelpDesk Sentinel — API (backend)

API Express + PostgreSQL du projet DevSecOps (ING-5-SSIR). > ⚠️ **Vous êtes sur `v1-vulnerable`.** Les sections « Protections (v2) » ci-dessous décrivent la cible à atteindre, **pas** l'état de ce code. Failles actuelles : [`../docs/FAILLES.md`](../docs/FAILLES.md). Sur cette version, `npm test` doit afficher **14 échecs** sur 20.

Stack : Node.js 22 · Express 5 · TypeScript · PostgreSQL 16 · zod · bcrypt · JWT (cookie httpOnly) · pino · prom-client.

## Lancer en local (sans Docker)

```bash
npm install
cp .env.example .env          # puis remplir les valeurs
npm run db:migrate            # crée les tables
SEED_PASSWORD='...' npm run db:seed   # comptes et tickets de démo
npm run dev                   # API sur :3000, métriques sur :9464/metrics
```

Variables obligatoires : `DATABASE_URL`, `JWT_SECRET` (32 caractères minimum). Sans elles, l'API refuse de démarrer.

Comptes de démo (mot de passe = `SEED_PASSWORD`) :

| Rôle | E-mail |
|---|---|
| Client | `fatma.amri@exemple.tn` (aussi `m.trabelsi@`, `n.karoui@`, `a.chaabane@`, `l.hamdi@exemple.tn`) |
| Agent | `omar.allagui@sentinel.local`, `sami.bensalah@sentinel.local` |
| Admin | `hamdi.chouchen@sentinel.local` |
| Piège | `admin.backup@sentinel.local` — mot de passe aléatoire ; toute tentative ouvre un incident |

## Tests de sécurité

```bash
cp .env.test.example .env.test   # base de test dédiée
npm test
```

20 tests vérifient les protections contre des attaques réelles, sur une vraie base PostgreSQL. Sur la future branche `v1-vulnerable`, ils doivent échouer : c'est la preuve que les corrections fonctionnent.

## Rejouer des attaques (démo de détection)

```bash
API_URL=http://localhost:3000 ATTACK_PASSWORD='...' npm run replay:attacks
```

Joue l'injection SQL, l'IDOR, l'élévation de rôle, le path traversal, le XSS, l'upload malveillant, le SSRF, la force brute, puis le honeytoken. Chaque attaque apparaît dans le Security Center, dans `/metrics` (`helpdesk_security_events_total`) et dans les journaux. Le honeytoken bannit l'IP pendant 1 h : redémarrer l'API pour lever le bannissement.
**Uniquement contre votre propre instance.**

## Routes

| Méthode | Route | Rôle | Rôle de la route |
|---|---|---|---|
| POST | `/api/auth/login` | public | Connexion, verrouillage après 5 essais, honeytoken |
| POST | `/api/auth/logout` | public | Supprime le cookie |
| GET | `/api/auth/me` | connecté | Profil de la session |
| POST | `/api/auth/register` | public | Inscription (même réponse si l'e-mail existe) |
| GET | `/api/tickets?q=` | connecté | Client : ses tickets · agent : ouverts · admin : tous |
| GET | `/api/tickets/:id` | connecté | 404 si le ticket n'est pas à vous (journalisé) |
| POST | `/api/tickets` | client | Multipart : champs + fichier ou `screenshotUrl` |
| POST | `/api/tickets/:id/messages` | connecté | Multipart ; `internal=true` réservé à l'équipe |
| PATCH | `/api/tickets/:id` | agent, admin | `{ status?, assignToMe? }` |
| POST | `/api/tickets/:id/contact` | agent, admin | Coordonnées en clair, **inscrit à l'audit** |
| GET | `/api/tickets/attachments/:id` | connecté | Téléchargement, accès vérifié via le ticket |
| PATCH | `/api/users/me` | connecté | Liste blanche stricte : `name`, `notifyByEmail`, `currentPassword`, `newPassword` |
| GET | `/api/admin/users` | admin | Comptes |
| PUT | `/api/admin/users/:id/role` | admin | Change le rôle et invalide les sessions de la personne |
| POST | `/api/admin/users/:id/block` · `unblock` | admin | Blocage |
| GET | `/api/admin/audit` | admin | Journal d'audit |
| GET | `/api/admin/security` | admin | Pipeline, cluster, détections 24 h, incident |
| POST | `/api/admin/incidents/:id/advance` | admin | Valide l'étape en cours du plan de réponse |

Les requêtes qui modifient des données (POST, PUT, PATCH, DELETE) doivent porter l'en-tête `X-Requested-With: sentinel` (anti-CSRF, en plus du cookie `SameSite=Strict`).

## Protections (v2) et faille correspondante

| n° | Faille (v1) | Protection v2 | Fichier |
|---|---|---|---|
| 1 | Injection SQL | Requêtes paramétrées partout, `LIKE` échappé | `lib/db.ts`, `routes/tickets.ts` |
| 2 | XSS stocké | Texte jamais transformé en HTML, CSP stricte (API et nginx), React échappe | `app.ts`, `frontend/nginx.conf` |
| 3 | IDOR | Vérification du propriétaire, 404 + événement `idor` | `routes/tickets.ts` (`loadTicket`) |
| 4 | Élévation de rôle | Schéma zod `.strict()`, événement `role_escalation` | `lib/validation.ts`, `routes/users.ts` |
| 5 | Secret en dur | Secrets uniquement par l'environnement, refus de démarrer sinon | `config.ts` |
| 6 | JWT faible | HS256 imposé, secret ≥ 32 caractères, émetteur vérifié, `token_version` | `lib/auth.ts` |
| 7 | Upload non contrôlé | Type réel par les premiers octets, 5 Mo, nom aléatoire | `lib/files.ts` |
| 8 | Path traversal | Fichiers désignés par identifiant en base, chemin vérifié | `lib/files.ts` (`storedPath`) |
| 9 | Force brute | Verrouillage par compte (5 essais, 15 min) + limite par IP | `routes/auth.ts` |
| 10 | Dépendance vulnérable | `npm audit` : 0 vulnérabilité ; Trivy dans le pipeline | `package-lock.json` |
| 11 | Mauvaise configuration | helmet, pas de `X-Powered-By`, erreurs génériques, métriques sur port séparé | `app.ts`, `server.ts` |
| 12 | SSRF | https, domaines autorisés, IP internes refusées après résolution DNS, pas de redirection | `lib/files.ts` |

## Détection et réponse

- **Journaux JSON** (pino) avec `correlationId` sur chaque ligne, renvoyé dans l'en-tête `X-Correlation-Id`. Mots de passe, cookies, e-mails et téléphones sont caviardés.
- **Métriques** sur `:9464/metrics` : `helpdesk_security_events_total{type}`, `helpdesk_login_attempts_total{result}`, `helpdesk_pii_reveals_total`, `helpdesk_http_requests_total`.
- **Événements** stockés dans `security_events` et affichés dans le Security Center.
- **Honeytoken** : une tentative sur `admin.backup@` ouvre un incident, bannit l'IP (confinement automatique) et répond comme un simple échec.
- **Audit** : la table `audit_log` refuse `UPDATE` et `DELETE` (trigger PostgreSQL).

## Docker

`Dockerfile` en 4 étapes, image finale **distroless non-root** (sans shell). Voir le `docker-compose.yml` à la racine.
Le fichier `security/status.json` est écrit par le pipeline CI ; tant qu'il n'est pas branché, le Security Center affiche « pipeline pas encore branché ».
