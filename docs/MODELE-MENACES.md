# Modèle de menace — HelpDesk Sentinel

Projet DevSecOps · ING-5-SSIR · Fatma Amri, Omar Allagui, Hamdi Chouchen
Méthode : **STRIDE** par composant et par flux · référentiel : **OWASP Top 10 2021**
Version analysée : `v2-secured` (les failles de `v1-vulnerable` sont détaillées dans [`FAILLES.md`](FAILLES.md))

> Ce document répond à deux questions : **qu'est-ce qui peut mal tourner**, et **qu'avons-nous fait contre**. Il liste aussi, honnêtement, ce que nous **ne traitons pas**.

---

## 1. Périmètre

| Inclus | Exclu |
|---|---|
| Interface React, nginx, API Express, PostgreSQL, stockage des pièces jointes | Sécurité physique, poste de travail des agents |
| Dépôt GitHub, pipeline GitHub Actions, images Docker | Hébergement réel en production (le projet tourne sur une VM et Minikube) |
| Déploiement Kubernetes (Minikube) et observabilité (Prometheus, Grafana, Loki) | Fournisseurs externes (messagerie, paiement) : non intégrés |

## 2. Architecture et frontières de confiance

```mermaid
flowchart LR
  subgraph INTERNET["Internet (non fiable)"]
    C["Client"]
    A["Agent"]
    AD["Admin"]
    X["Attaquant"]
  end

  subgraph EDGE["Frontière 1 : entrée HTTP"]
    N["nginx<br/>(interface React + relais /api)"]
  end

  subgraph APP["Frontière 2 : réseau applicatif"]
    API["API Express<br/>(auth, tickets, admin)"]
    M["Métriques :9464<br/>(interne)"]
  end

  subgraph DATA["Frontière 3 : données"]
    DB[("PostgreSQL<br/>users, tickets, audit_log")]
    FS[("Pièces jointes<br/>volume uploads")]
  end

  subgraph OUT["Sortant"]
    IMG["Domaines autorisés<br/>(capture par URL)"]
  end

  subgraph SUPPLY["Chaîne logicielle"]
    GH["Dépôt GitHub"]
    CI["Pipeline Actions"]
    REG["Images de base<br/>npm"]
  end

  C & A & AD & X -->|"HTTPS (HTTP en local)"| N
  N -->|"/api"| API
  API --> DB
  API --> FS
  API -->|"anti-SSRF"| IMG
  M -.->|"scrape"| P["Prometheus / Loki / Grafana"]
  API -.->|"journaux JSON"| P
  GH --> CI
  REG --> CI
  CI -->|"images scannées"| K["Minikube"]
```

**Frontières de confiance :**
1. **Internet → nginx :** rien de ce qui arrive du navigateur n'est fiable, ni le corps, ni les en-têtes, ni le rôle affiché par l'interface.
2. **nginx → API :** seule l'API décide des droits. Le contrôle d'accès de l'interface n'est qu'un confort d'affichage.
3. **API → données :** seule l'API parle à la base. La base n'a aucun port publié.
4. **Chaîne logicielle :** une dépendance, une image de base ou un compte GitHub compromis donne un accès direct au code livré.

## 3. Biens à protéger

| Bien | Où | Pourquoi c'est sensible | Besoin principal |
|---|---|---|---|
| Comptes et hachés de mots de passe | `users` | Accès aux comptes | Confidentialité |
| Coordonnées clients (e-mail, téléphone) | `users` | Données personnelles | Confidentialité |
| Contenu des tickets et pièces jointes | `tickets`, `messages`, volume `uploads` | Données personnelles, factures, captures | Confidentialité, intégrité |
| Notes internes des agents | `messages.internal` | Ne doivent jamais atteindre le client | Confidentialité |
| Rôles (client, agent, admin) | `users.role` | Élévation de privilèges | Intégrité |
| Secret JWT, mot de passe de la base | variables d'environnement, `.env` | Forger une session, lire toute la base | Confidentialité |
| Journal d'audit | `audit_log` | Preuve de qui a fait quoi | Intégrité, non-répudiation |
| Code source et pipeline | GitHub | Point d'entrée de toute la chaîne | Intégrité |
| Disponibilité du service | API, base | Le support doit répondre (SLA) | Disponibilité |

## 4. Acteurs

| Acteur | Ce qu'il peut faire légitimement | Menace typique |
|---|---|---|
| Visiteur anonyme | S'inscrire, se connecter | Force brute, énumération, injection |
| Client authentifié | Ses tickets, ses messages, son profil | Lire les tickets des autres, devenir admin, piéger les agents (XSS, upload) |
| Agent | Tous les tickets ouverts, coordonnées sur demande (auditée) | Curiosité abusive sur les données personnelles |
| Admin | Rôles, blocages, audit, sécurité | Abus de pouvoir, compte volé |
| Attaquant externe | Rien | Vol de session, SSRF, exploitation de CVE |
| Membre de l'équipe ou dépendance compromise | Pousser du code | Secret commité, dépendance piégée |

## 5. Points d'entrée

| Point d'entrée | Authentification | Entrées non fiables |
|---|---|---|
| `POST /api/auth/login`, `/register` | Aucune | e-mail, mot de passe, nom |
| `GET /api/tickets?q=` | Session | texte de recherche |
| `GET /api/tickets/:id`, `/attachments/:id` | Session | identifiants |
| `POST /api/tickets` (multipart) | Session client | titre, description, fichier, URL de capture |
| `POST /api/tickets/:id/messages` | Session | texte, fichier, `internal` |
| `PATCH /api/users/me` | Session | corps JSON entier |
| `/api/admin/*` | Session admin | identifiants, rôle |
| Port 9464 `/metrics` | Aucune (**interne seulement**) | — |
| Pull Request GitHub | Compte GitHub | code, dépendances, workflows |

---

## 6. Analyse STRIDE

Échelle : **Probabilité** (P) et **Impact** (I) de 1 à 3, **Risque = P × I**. Le risque indiqué est celui **avant** les mesures de la v2.
État : ✅ traité · 🟡 partiellement traité · ❌ non traité (risque accepté ou hors périmètre).

### 6.1 Authentification et session (API `/auth`, cookie)

| # | STRIDE | Menace | P×I | Mesure v2 | Faille v1 | État |
|---|---|---|---|---|---|---|
| T1 | **S**poofing | Deviner un mot de passe par force brute | 3×3=9 | Verrouillage après 5 essais pendant 15 min, 30 requêtes par IP sur 15 min, bcrypt coût 12 | n°9 | ✅ |
| T2 | **I**nformation disclosure | Savoir quels e-mails ont un compte | 3×1=3 | Message et temps de réponse identiques (haché factice), inscription toujours en 202 | n°9 | ✅ |
| T3 | **S**poofing | Forger un jeton admin | 2×3=6 | Secret ≥ 32 caractères venant de l'environnement, `HS256` imposé, émetteur vérifié | n°5, n°6 | ✅ |
| T4 | **S**poofing | Voler le cookie via un script injecté | 2×3=6 | Cookie `HttpOnly`, `SameSite=Strict`, limité à `/api`, CSP stricte | n°2, n°6 | ✅ |
| T5 | **E**levation | Garder ses droits après un blocage ou une rétrogradation | 2×3=6 | Utilisateur relu en base à chaque requête, `token_version` incrémenté | n°6 | ✅ |
| T6 | **T**ampering | CSRF : faire agir un utilisateur connecté depuis un autre site | 2×2=4 | `SameSite=Strict` + en-tête `X-Requested-With` obligatoire | — | ✅ |
| T7 | **S**poofing | Compte admin ou agent volé (phishing, réutilisation de mot de passe) | 2×3=6 | Règles de mot de passe, honeytoken, audit des connexions du personnel | — | 🟡 **Pas de MFA réel** : la colonne `mfa` est affichée mais aucun second facteur n'est demandé. |
| T8 | **S**poofing | Réinitialisation du mot de passe détournée | — | Fonction non implémentée (lien « Oublié ? » inactif) | — | ❌ Hors périmètre. À concevoir avec un jeton à usage unique et une expiration courte. |

### 6.2 Tickets, messages et données personnelles (API `/tickets`)

| # | STRIDE | Menace | P×I | Mesure v2 | Faille v1 | État |
|---|---|---|---|---|---|---|
| T9 | **I**nformation disclosure | Lire le ticket d'un autre client en changeant l'id | 3×3=9 | Contrôle du propriétaire, **404** (pas 403), événement `idor` | n°3 | ✅ |
| T10 | **T**ampering / **I** | Injection SQL dans la recherche | 3×3=9 | Requêtes paramétrées partout, `LIKE` échappé, 100 caractères max | n°1 | ✅ |
| T11 | **I**nformation disclosure | Notes internes envoyées au client | 2×2=4 | Filtrées **dans la requête SQL**, jamais envoyées au client | — | ✅ |
| T12 | **I**nformation disclosure | Agent qui consulte des coordonnées sans raison | 2×2=4 | Masquées par défaut, affichage en clair = `POST` **audité** + métrique | — | 🟡 L'abus est **tracé, pas empêché**. Une revue périodique du journal est nécessaire. |
| T13 | **E**levation | XSS stocké dans un message, exécuté chez l'agent | 3×3=9 | React échappe le texte, CSP `default-src 'none'` (API) et CSP stricte (nginx) | n°2 | ✅ |

### 6.3 Profil et administration (`/users/me`, `/admin`)

| # | STRIDE | Menace | P×I | Mesure v2 | Faille v1 | État |
|---|---|---|---|---|---|---|
| T14 | **E**levation | Mass assignment `{"role":"admin"}` | 3×3=9 | Schéma zod `.strict()` (liste blanche), événement `role_escalation` | n°4 | ✅ |
| T15 | **E**levation | Un admin se retire ou s'attribue des droits sans trace | 1×3=3 | Impossible de modifier son propre compte, chaque changement de rôle est audité | — | ✅ |
| T16 | **R**epudiation | Un admin nie avoir changé un rôle | 2×2=4 | `audit_log` en **insertion seule** (trigger PostgreSQL), identifiant de corrélation, IP | — | 🟡 Le propriétaire de la base peut encore faire `TRUNCATE` (utilisé par le seed). La copie des journaux dans Loki réduit ce risque. |

### 6.4 Fichiers et requêtes sortantes

| # | STRIDE | Menace | P×I | Mesure v2 | Faille v1 | État |
|---|---|---|---|---|---|---|
| T17 | **T**ampering / **E** | Upload d'un fichier piégé (HTML, script) | 3×3=9 | Type réel lu dans les premiers octets (PDF, PNG, JPG), 5 Mo max, nom UUID, téléchargement `attachment` + `nosniff` + CSP `none` | n°7 | 🟡 **Pas d'antivirus** : un PDF malveillant mais « vrai PDF » passe. Le libellé « vérifié » signifie « type vérifié ». |
| T18 | **I**nformation disclosure | Path traversal `../../etc/passwd` | 3×3=9 | Fichier désigné par **identifiant en base**, `storedPath()` vérifie le dossier | n°8 | ✅ |
| T19 | **I** / **E** | SSRF vers le réseau interne ou les métadonnées cloud | 2×3=6 | https uniquement, domaines autorisés, IP internes refusées **après résolution DNS**, pas de redirection, 5 s, 5 Mo | n°12 | 🟡 Le **DNS rebinding** (le domaine change d'IP entre la vérification et la requête) reste théoriquement possible : il faudrait épingler l'IP résolue. |

### 6.5 Disponibilité

| # | STRIDE | Menace | P×I | Mesure v2 | État |
|---|---|---|---|---|---|
| T20 | **D**enial of service | Saturer l'API (requêtes, gros corps) | 2×2=4 | JSON limité à 50 ko, fichiers à 5 Mo, limites CPU et mémoire des conteneurs | 🟡 Pas de limite de débit globale (seulement sur `/auth`). |
| T21 | **D**enial of service | Bloquer un compte légitime avec 5 faux essais | 2×1=2 | Blocage de 15 min seulement, déblocage par l'admin | 🟡 Risque accepté : c'est le compromis classique du verrouillage. |
| T22 | **D**enial of service | Contourner bannissement et limite avec plusieurs réplicas | 2×2=4 | — | ❌ Bannissement et limite sont **en mémoire, par processus**. Avec plusieurs réplicas, il faudrait un stockage partagé (Redis). |

### 6.6 Configuration, conteneurs et Kubernetes

| # | STRIDE | Menace | P×I | Mesure v2 | Faille v1 | État |
|---|---|---|---|---|---|---|
| T23 | **I**nformation disclosure | Pile d'erreur, version du framework, métriques publiques | 3×1=3 | helmet, pas de `X-Powered-By`, erreurs génériques, métriques sur port interne | n°11 | ✅ |
| T24 | **E**levation | Évasion de conteneur depuis un processus root | 2×3=6 | Images distroless et nginx **non-root**, `read_only`, `cap_drop: ALL`, `no-new-privileges`, Kyverno (§4.5) | n°11 | ✅ en compose · Kubernetes : voir §4.5 |
| T25 | **I**nformation disclosure | Base de données joignable depuis le réseau | 2×3=6 | Aucun port publié, réseaux séparés, NetworkPolicy « tout refusé par défaut » (§4.5) | n°11 | ✅ en compose · Kubernetes : voir §4.5 |
| T26 | **I**nformation disclosure | Trafic en clair (HTTP) | 2×2=4 | Cookie `Secure` activable (`COOKIE_SECURE=true`) | — | ❌ En local, on sert en **HTTP** : risque accepté pour le développement. TLS est prévu via l'Ingress Kubernetes. |

### 6.7 Chaîne logicielle (dépôt, CI, dépendances)

| # | STRIDE | Menace | P×I | Mesure v2 | Faille v1 | État |
|---|---|---|---|---|---|---|
| T27 | **I**nformation disclosure | Secret commité dans Git | 3×3=9 | Gitleaks sur **tout l'historique** (bloquant), `.env` ignoré, révocation puis purge | n°5 | ✅ (purge : étape 13 de `CORRECTIONS.md`) |
| T28 | **T**ampering | Dépendance npm vulnérable | 3×2=6 | Trivy fs bloquant (HIGH/CRITICAL corrigeables), `npm ci` avec lockfile | n°10 | ✅ |
| T29 | **T**ampering | Dépendance malveillante (typosquatting, compte de mainteneur volé) | 1×3=3 | Lockfile figé, peu de dépendances | — | 🟡 Une CVE connue est détectée, un **paquet piégé encore inconnu** ne l'est pas. |
| T30 | **T**ampering | Image de base vulnérable | 3×2=6 | Trivy image bloquant, distroless (de 188 vulnérabilités HIGH/CRITICAL corrigeables à quelques-unes) | n°11 | ✅ |
| T31 | **T**ampering | Code non relu poussé sur `main` | 2×3=6 | Branche protégée : PR, 1 approbation, Porte de sécurité obligatoire, force push interdit | — | 🟡 Approbation temporairement à 0 sur `securisation` (exception documentée dans `POLITIQUE-BLOCAGE.md`). |
| T32 | **E**levation | Workflow CI modifié pour exfiltrer des secrets | 1×3=3 | `permissions: contents: read`, aucun secret de production dans le CI (secrets de test jetables) | — | 🟡 Les actions tierces sont référencées par version (`@v4`), pas par SHA. |

### 6.8 Détection et réponse

| # | STRIDE | Menace | Mesure v2 | État |
|---|---|---|---|---|
| T33 | **R**epudiation | Attaque non remarquée | Événements de sécurité vers les journaux JSON, Prometheus et le Security Center, plus un honeytoken qui ouvre un incident et bannit l'IP | 🟡 La détection repose sur des **motifs connus** (expressions régulières) : une attaque encodée autrement peut passer inaperçue, même si elle reste **bloquée** par les protections. |
| T34 | **I**nformation disclosure | Données sensibles dans les journaux | Caviardage pino (mots de passe, cookies, e-mails, téléphones) | ✅ |

---

## 7. Correspondance OWASP Top 10 2021

| OWASP | Menaces | Failles v1 corrigées |
|---|---|---|
| A01 Broken Access Control | T9, T14, T18 | n°3, n°4, n°8 |
| A02 Cryptographic Failures | T26 | — (HTTPS prévu sur Kubernetes) |
| A03 Injection | T10, T13 | n°1, n°2 |
| A04 Insecure Design | T17, T21 | n°7 |
| A05 Security Misconfiguration | T23, T24, T25 | n°11 |
| A06 Vulnerable and Outdated Components | T28, T30 | n°10 |
| A07 Identification and Authentication Failures | T1, T2, T3, T4, T5, T7 | n°5, n°6, n°9 |
| A08 Software and Data Integrity Failures | T29, T31, T32 | — (pipeline + protection de branche) |
| A09 Security Logging and Monitoring Failures | T16, T33, T34 | — (journaux, audit, détection) |
| A10 Server-Side Request Forgery | T19 | n°12 |

## 8. Risques résiduels et suites

| Priorité | Risque | Action proposée |
|---|---|---|
| 1 | Pas de MFA réel (T7) | TOTP obligatoire pour les agents et les admins |
| 2 | HTTP en local (T26) | TLS sur l'Ingress Kubernetes + `COOKIE_SECURE=true` |
| 3 | Pas d'antivirus (T17) | ClamAV en analyse asynchrone, fichier en quarantaine en attendant |
| 4 | Bannissement en mémoire (T22) | Redis partagé si l'API passe à plusieurs réplicas |
| 5 | Détection par motifs (T33) | Compléter par des alertes de comportement (pics de 401/403/404 par IP) dans Prometheus |
| 6 | Abus d'un agent (T12) | Alerte si un agent affiche plus de N coordonnées par heure |
| 7 | Réinitialisation de mot de passe absente (T8) | Jeton à usage unique, 30 min, envoyé par e-mail |

## 9. Ce que ce modèle ne garantit pas

- Il est construit à partir de **ce que nous savons** de l'application. Une menace que personne n'a imaginée n'y figure pas.
- Les scores P×I sont des **estimations d'équipe**, pas des mesures.
- Un ✅ veut dire « une protection existe et un test ou un scan la vérifie ». Cela ne veut pas dire « impossible à contourner ». Les 20 tests couvrent les attaques **que nous avons écrites**, pas toutes les variantes possibles.
