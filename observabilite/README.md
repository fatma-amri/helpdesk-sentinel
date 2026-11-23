# Observabilité — HelpDesk Sentinel

Cette pile permet de **voir une attaque pendant qu'elle se produit**. L'application compte chaque attaque qu'elle détecte (métriques) et écrit chaque détail dans des journaux JSON avec un identifiant de corrélation. Cette pile collecte ces deux sources, les affiche dans un tableau de bord et déclenche des alertes.

| Outil | Rôle | Adresse |
|---|---|---|
| **Prometheus** | Lit les métriques de l'API toutes les 15 s (`api:9464/metrics`) et évalue les alertes | `http://IP_VM:9090` |
| **Alloy** | Lit les journaux des conteneurs `helpdesk-sentinel` et les envoie à Loki | — |
| **Loki** | Stocke les journaux et permet de les chercher | — |
| **Grafana** | Tableau de bord « HelpDesk Sentinel — Sécurité » (Prometheus + Loki) | `http://IP_VM:3001` |

```
API (helpdesk_security_events_total, journaux JSON)
   ├── métriques :9464 ──► Prometheus ──► alertes + Grafana
   └── journaux stdout ──► Alloy ──► Loki ──────► Grafana
```

## Métriques utilisées (déjà présentes dans l'API)

| Métrique | Signification |
|---|---|
| `helpdesk_security_events_total{type}` | Attaques détectées : `sqli`, `xss`, `path_traversal`, `idor`, `bruteforce`, `honeytoken`, `role_escalation`, `ssrf`, `upload_rejected`, `ip_banned`, `forbidden` |
| `helpdesk_login_attempts_total{result}` | Connexions : `success`, `failure`, `locked`, `honeytoken` |
| `helpdesk_http_requests_total{method,route,status}` | Requêtes HTTP par route et par code |
| `helpdesk_pii_reveals_total` | Affichages de données personnelles masquées |

## Alertes (`prometheus/alertes.yml`)

| Alerte | Condition | Gravité |
|---|---|---|
| `AttaqueDetectee` | Au moins 1 événement de sécurité en 5 min (par type) | warning |
| `ForceBruteProbable` | Plus de 10 échecs de connexion en 5 min | warning |
| `HoneytokenUtilise` | Le compte piège `admin.backup` a été utilisé | critical |
| `ApiInjoignable` | Prometheus n'arrive plus à lire l'API depuis 1 min | critical |

Les alertes s'affichent dans **Prometheus → Alerts**. Pour un vrai déploiement, on ajouterait Alertmanager (e-mail, Slack).

## Lancer la pile

L'application doit déjà tourner (`docker compose up -d` à la racine du dépôt).

```bash
cd ~/helpdesk-sentinel/observabilite
cp .env.example .env
nano .env                    # choisir GRAFANA_ADMIN_PASSWORD
chmod 600 .env
docker compose up -d
docker compose ps            # prometheus, loki, alloy, grafana : running
```

**Après la correction n°11**, l'application passe sur des réseaux séparés. Dans `observabilite/.env`, remplacez `APP_NETWORK=helpdesk-sentinel_default` par `APP_NETWORK=helpdesk-sentinel_backend`, puis relancez avec `docker compose up -d`.

## Vérifier

1. **Prometheus** (`http://IP_VM:9090`) → *Status → Targets* : `helpdesk-api` doit être **UP**.
2. **Grafana** (`http://IP_VM:3001`, utilisateur `admin`) → *Dashboards → HelpDesk Sentinel → HelpDesk Sentinel — Sécurité*.
3. **Déclencher une attaque**, puis attendre 15 à 30 s :
   ```bash
   curl -s "http://localhost:8080/api/health?q=%27%20OR%201%3D1--"   # tentative d'injection SQL
   ```
   - Le compteur « Attaques détectées » augmente, et la courbe `sqli` apparaît.
   - Le panneau « Journal des attaques détectées » affiche la ligne `security.sqli`, avec l'IP, le chemin et le `correlationId`.
   - Dans Prometheus → *Alerts*, `AttaqueDetectee` passe en **firing**.
4. **Remonter une attaque grâce au correlationId** : dans Grafana → *Explore* → Loki, cherchez :
   ```
   {app="helpdesk-sentinel"} |= "<correlationId>"
   ```
   Toutes les lignes de cette requête apparaissent, de la réception à la réponse.

## Correctif associé : `metriques-a-zero.patch`

Prometheus ne compte pas le **tout premier** événement d'une série qui n'existait pas encore. Sans ce correctif, la première injection SQL n'apparaîtrait ni dans les alertes ni dans les courbes. Le correctif crée toutes les séries à 0 au démarrage de l'API, dans `backend/src/lib/metrics.ts`. Il est vérifié : il compile et ne touche aucun fichier des 12 corrections.

## Limites connues (pour le rapport)

- **Alloy lit `/var/run/docker.sock`**, même en lecture seule : un accès équivalent à root sur l'hôte. C'est acceptable sur une VM de TP. Sur Kubernetes, on utiliserait un DaemonSet qui lit `/var/log/pods`, sans socket Docker.
- **Pas de HTTPS ni d'Alertmanager.** Grafana est protégé par mot de passe, mais Prometheus (9090) n'a aucune authentification : ne pas exposer ces ports hors de la VM.
- **Rétention limitée** : 7 jours pour Prometheus, configuration par défaut pour Loki.
- **La détection dépend de l'application** : une attaque que l'API ne reconnaît pas ne crée ni métrique ni alerte.
