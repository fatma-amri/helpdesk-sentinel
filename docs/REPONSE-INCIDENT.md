# Plan de réponse à incident — HelpDesk Sentinel

Projet DevSecOps · ING-5-SSIR · Responsable : **Hamdi Chouchen** (observabilité) · relecture : Fatma Amri, Omar Allagui
Version applicable : `v2-secured` (Docker Compose sur la VM, ou Minikube namespace `helpdesk`)

Ce plan dit **qui fait quoi, dans quel ordre**, quand une alerte de sécurité se déclenche. Il suit les 5 phases demandées : **détecter, contenir, éradiquer, rétablir, tirer les leçons**. La section 7 rejoue un incident réel sur notre application.

---

## 1. Rôles

| Rôle | Titulaire | Responsabilité |
|---|---|---|
| Responsable d'incident | Hamdi | Ouvre la fiche d'incident, décide de la gravité, coordonne, clôt |
| Analyste | Fatma | Remonte la requête dans Loki, identifie la faille ou le compte visé, propose la correction |
| Exploitation | Omar | Applique les mesures de confinement (réseau, déploiement, secrets) et le retour à la normale |

Si le titulaire est absent, un autre membre prend le rôle. Une seule personne coordonne à la fois.

## 2. Sources de détection

| Source | Où | Ce qu'on y voit |
|---|---|---|
| Alertes Prometheus | `http://IP_VM:9090` → *Alerts* | Les 4 alertes de la section 3 |
| Tableau de bord Grafana | `http://IP_VM:3001` → *HelpDesk Sentinel — Sécurité* | Compteurs et courbes par type d'attaque, connexions, codes HTTP, journal des attaques |
| Journaux Loki | Grafana → *Explore* → Loki | Le détail de chaque requête, relié par son `correlationId` |
| Security Center | Interface admin → *Sécurité* | Incidents ouverts (honeytoken), IP bannies, état du dernier pipeline |
| Journal d'audit | Interface admin → *Journal d'audit* | Actions sensibles (affichage de coordonnées, changements de rôle) — insertion seule, non modifiable |

Les journaux sont en JSON, sans mot de passe, cookie, e-mail ni téléphone en clair (caviardage pino).

## 3. Alertes et gravité

| Alerte | Condition | Gravité | Délai de prise en charge |
|---|---|---|---|
| `HoneytokenUtilise` | Le compte piège `admin.backup@sentinel.local` a été utilisé | **Critique** | Immédiat |
| `ApiInjoignable` | Prometheus ne lit plus l'API depuis 1 min | **Critique** | Immédiat |
| `ForceBruteProbable` | Plus de 10 échecs de connexion en 5 min | Élevée | 15 min |
| `AttaqueDetectee` | Au moins 1 événement de sécurité en 5 min (par type : `sqli`, `xss`, `path_traversal`, `idor`, `role_escalation`, `ssrf`, `upload_rejected`…) | Moyenne | 1 h |

**Remonter la gravité** d'un cran si l'attaque a **réussi** (réponse 200 là où on attendait 403/404, donnée exposée), si elle vient d'un compte authentifié, ou si plusieurs types se suivent depuis la même IP (attaque en chaîne, par exemple n°8 → n°5 en v1).

> Limite connue : il n'y a pas d'Alertmanager. Les alertes s'affichent dans Prometheus et Grafana, mais personne n'est prévenu par e-mail ou Slack. En exploitation réelle, c'est la première chose à ajouter.

## 4. Les 5 phases

### 4.1 Détecter et qualifier (Responsable d'incident)

1. Noter l'heure de l'alerte, son nom et ses labels (`type`, IP si présente).
2. Ouvrir une fiche d'incident (modèle en section 6).
3. Dans Grafana, panneau *Journal des attaques détectées* : relever l'IP source, la route visée et le `correlationId`.
4. Remonter toute la requête dans Loki :
   ```
   {app="helpdesk-sentinel"} |= "<correlationId>"
   ```
   puis toutes les requêtes de la même IP sur la dernière heure :
   ```
   {app="helpdesk-sentinel"} |= "<ip>" | json | line_format "{{.time}} {{.method}} {{.url}} {{.statusCode}}"
   ```
5. Répondre à trois questions, et les écrire dans la fiche :
   - **L'attaque a-t-elle réussi ?** (code de réponse, données renvoyées)
   - **Quel compte est en jeu ?** (anonyme, client, agent, admin)
   - **Est-ce un faux positif ?** (scan ZAP autorisé, test de l'équipe : comparer l'IP et l'heure avec le planning des scans)

### 4.2 Contenir (Exploitation)

Objectif : arrêter les dégâts **sans détruire les preuves**. Ne rien supprimer à ce stade.

| Situation | Mesure de confinement | Automatique ? |
|---|---|---|
| Honeytoken utilisé | IP bannie 1 h, incident ouvert dans le Security Center | ✅ Oui (application) |
| Force brute | Compte verrouillé après échecs répétés, limiteur de débit sur `/api/auth/login` | ✅ Oui (application) |
| Compte légitime compromis | Révoquer toutes ses sessions en incrémentant son `token_version` (les JWT en cours deviennent invalides), puis réinitialiser le mot de passe | ❌ Manuel |
| IP hostile persistante après 1 h | Bloquer l'IP en amont (pare-feu de la VM, ou règle de l'Ingress sur Kubernetes) | ❌ Manuel |
| Composant compromis (API) | Kubernetes : `kubectl -n helpdesk scale deploy/api --replicas=0` ; Compose : `docker compose stop api`. L'interface reste en ligne et affiche une erreur propre | ❌ Manuel |
| Secret exposé (`JWT_SECRET`, mot de passe BD) | **Révoquer d'abord** : générer un nouveau secret et redéployer (section 4.3), purger ensuite | ❌ Manuel |

Avant toute action manuelle, **conserver les preuves** :
```bash
mkdir -p ~/incidents/INC-AAAAMMJJ-NN && cd ~/incidents/INC-AAAAMMJJ-NN
docker compose -f ~/helpdesk-sentinel/docker-compose.yml logs --since 2h api > api.log          # Compose
kubectl -n helpdesk logs deploy/api --since=2h > api.log                                        # Kubernetes
curl -s 'http://localhost:9090/api/v1/query?query=helpdesk_security_events_total' > metriques.json
sha256sum * > empreintes.txt
```
Les empreintes prouvent ensuite que les fichiers n'ont pas été modifiés.

### 4.3 Éradiquer (Analyste + Exploitation)

1. **Trouver la cause** : relier l'attaque à une menace du modèle (`docs/MODELE-MENACES.md`) et, si c'est une faille connue, à `docs/FAILLES.md`.
2. **Écrire d'abord le test** qui reproduit l'attaque (dans `backend/test/`), vérifier qu'il échoue.
3. **Corriger** sur une branche `fix/…`, ouvrir une PR : la Porte de sécurité (Semgrep, Trivy, Gitleaks, Trivy config, tests) doit être verte, et `main` exige une approbation.
4. **Secret exposé** :
   ```bash
   # Kubernetes : nouveau secret, puis redémarrage — l'ancien JWT_SECRET ne valide plus aucun jeton
   kubectl -n helpdesk create secret generic <nom-du-secret> --from-literal=JWT_SECRET="$(openssl rand -base64 48)" \
     --dry-run=client -o yaml | kubectl apply -f -
   kubectl -n helpdesk rollout restart deploy/api
   ```
   Vérifier qu'un jeton signé avec l'ancien secret renvoie **401**. Ensuite seulement, retirer le secret de l'historique Git (`git filter-repo`) et vérifier `gitleaks detect` → *no leaks found*. C'est la procédure déjà suivie pour la faille n°5.

### 4.4 Rétablir (Exploitation)

1. Redéployer la version corrigée : Compose `docker compose up -d --build` ; Kubernetes `kubectl -n helpdesk rollout status deploy/api`.
2. Vérifications avant de déclarer le service rétabli :
   - `curl -s http://localhost:8080/api/health` → `{"status":"ok"}` ;
   - Prometheus *Targets* : `helpdesk-api` **UP**, `ApiInjoignable` inactive ;
   - rejouer l'attaque d'origine : elle doit être **refusée** et **détectée** (le compteur augmente, la réponse est 400/403/404) ;
   - les 20 tests de sécurité passent dans le pipeline.
3. Surveiller renforcée pendant 24 h : garder le tableau de bord ouvert sur la même IP et le même type d'attaque.
4. Retour arrière si la correction casse le service : `kubectl -n helpdesk rollout undo deploy/api`.

### 4.5 Tirer les leçons (tous, sous 48 h)

Réunion courte, sans recherche de coupable. On répond par écrit dans la fiche :
- Qu'est-ce qui a marché ? Qu'est-ce qui a tardé ?
- Combien de temps entre l'attaque et la détection, puis entre la détection et le confinement ?
- **Pourquoi nos contrôles ne l'ont-ils pas arrêtée plus tôt ?** (règle Semgrep manquante, test absent, alerte trop large…)
- Actions : nouvelle règle Semgrep, nouveau test, nouvelle alerte, mise à jour du modèle de menace. Chaque action a un responsable et une date.

## 5. Fiches réflexes par alerte

**`HoneytokenUtilise` (critique).** Personne n'a de raison légitime d'utiliser ce compte : toute tentative est hostile ou une erreur de l'équipe. → Vérifier dans le Security Center que l'IP est bannie. Chercher dans Loki ce que cette IP a fait **avant** (reconnaissance, autres comptes essayés). Si elle avait déjà une session valide sur un autre compte, révoquer ce compte (`token_version`). Bloquer l'IP en amont si elle revient après 1 h.

**`ForceBruteProbable` (élevée).** → Identifier le ou les comptes visés et les IP. Une seule IP sur plusieurs comptes = *password spraying* ; plusieurs IP sur un compte = attaque distribuée, le bannissement d'IP ne suffit plus. Prévenir le titulaire du compte, et forcer un changement de mot de passe si une connexion `success` suit une série d'échecs.

**`AttaqueDetectee` (moyenne).** → Lire le `type`. Vérifier le code de réponse dans Loki : 4xx = attaque bloquée, on documente ; 2xx sur une route sensible = attaque **réussie**, on passe en gravité élevée et on suit les 5 phases complètes.

**`ApiInjoignable` (critique).** → Peut être une panne ou un déni de service. `kubectl -n helpdesk get pods` / `docker compose ps`, puis les journaux du conteneur. Si un pod redémarre en boucle sous charge, les limites CPU/mémoire (imposées par Kyverno) protègent le nœud ; chercher la source de la charge avant de relever les limites.

## 6. Modèle de fiche d'incident

```
ID            : INC-AAAAMMJJ-NN
Alerte        : …                 Gravité : …
Détection     : (heure)           Confinement : (heure)        Clôture : (heure)
IP / compte   : …
correlationId : …
Résumé        : ce qui s'est passé, en 3 lignes
Réussie ?     : oui / non — preuve : …
Mesures       : contenir … / éradiquer … / rétablir …
Preuves       : ~/incidents/INC-…/ (empreintes.txt)
Leçons        : …
Actions       : (action, responsable, date)
```

## 7. Exercice réel — rejeu sur notre application

L'exercice se lance sur la v2, sur la VM, et sert aussi de scénario pour la démo.

```bash
# 1. Reconnaissance puis injection SQL (détectée comme sqli)
for i in 1 2 3; do curl -s "http://localhost:8080/api/health?q=%27%20OR%201%3D1--" > /dev/null; done

# 2. Tentative sur le compte piège (honeytoken)
curl -s -H 'Content-Type: application/json' -H 'X-Requested-With: sentinel' \
  -d '{"email":"admin.backup@sentinel.local","password":"admin123"}' http://localhost:8080/api/auth/login

# 3. La même IP réessaie : elle doit être refusée (bannie)
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/api/health
```

Déroulé attendu, à compléter avec les **heures réelles** et des captures :

| Phase | Ce qu'on fait | Résultat attendu | Heure réelle |
|---|---|---|---|
| Détecter | Prometheus → *Alerts* | `AttaqueDetectee` (sqli) puis `HoneytokenUtilise` en *firing* | |
| Qualifier | Grafana → journal des attaques, puis Loki avec le `correlationId` | IP de la VM, route `/api/auth/login`, réponse refusée → attaque **non réussie** | |
| Contenir | Security Center | Incident ouvert, IP bannie 1 h (étape 3 refusée) | |
| Éradiquer | Rien à corriger : la v2 a bloqué l'attaque | Documenter : aucune faille exploitée | |
| Rétablir | Fin du bannissement (1 h) ou redémarrage de l'API | `/api/health` → `{"status":"ok"}` | |
| Leçons | Réunion 15 min | Voir ci-dessous | |

Leçons déjà identifiées pendant nos essais :
- **Le scan ZAP a déclenché des centaines d'événements** (`sqli`, `xss`, `path_traversal`). Sans planning des scans partagé, l'équipe aurait pu traiter un test autorisé comme une vraie attaque. → Action : annoncer chaque scan (heure, IP) dans le canal de l'équipe.
- **La toute première attaque n'était pas comptée** : Prometheus ignore le premier incrément d'une série qui n'existe pas encore. → Corrigé en créant toutes les séries à 0 au démarrage de l'API (`backend/src/lib/metrics.ts`).
- **Le bannissement est en mémoire** : il disparaît au redémarrage de l'API et ne serait pas partagé entre plusieurs réplicas. → Risque accepté pour le projet ; en production, stockage partagé (Redis).
- **Bannir par IP peut bloquer un innocent** derrière un même NAT (salle de TP, entreprise). → Risque accepté ; à surveiller dans les retours utilisateurs.

## 8. Ce que ce plan ne couvre pas

- Les attaques que l'API **ne reconnaît pas** : la détection repose sur des motifs connus ; une attaque inédite et réussie ne crée ni métrique ni alerte. Seuls les codes HTTP anormaux pourraient la trahir.
- La compromission du **nœud** ou de **Minikube** lui-même : hors périmètre du projet.
- La **notification** des personnes concernées (RGPD, délai de 72 h vers l'autorité) si des données clients fuitaient réellement : à prévoir dans une vraie organisation.
