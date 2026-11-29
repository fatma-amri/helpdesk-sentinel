# HelpDesk Sentinel

Projet DevSecOps · ING-5-SSIR · TEK-UP University
Équipe : **Fatma Amri, Omar Allagui, Hamdi Chouchen**

Système de tickets de support (rôles **client / agent / admin**), livré d'abord **volontairement vulnérable** (12 failles), puis sécurisé sur tout son cycle de vie : code, build, conteneur, déploiement Kubernetes, détection en production.

| Version | Où | Contenu |
|---|---|---|
| `v1-vulnerable` | tag [`v1-vulnerable`](https://github.com/fatma-amri/helpdesk-sentinel/tree/v1-vulnerable) | 12 failles réelles, marquées `FAILLE n°X (v1)` dans le code. **Ne jamais l'exposer sur Internet.** |
| `v2-secured` | branche `main` (tag [`v2-secured`](https://github.com/fatma-amri/helpdesk-sentinel/tree/v2-secured)) | les 12 failles corrigées, pipeline bloquant, Kubernetes durci, observabilité |

Différences ligne par ligne : [`v1-vulnerable...v2-secured`](https://github.com/fatma-amri/helpdesk-sentinel/compare/v1-vulnerable...v2-secured)

## Ce que le projet démontre (cahier des charges §4)

| Exigence | État | Où le vérifier |
|---|---|---|
| 4.1 Application et conteneur | ✅ | `backend/Dockerfile` (multi-étapes, distroless `nonroot`), `frontend/Dockerfile` (nginx-unprivileged, uid 101), `docker-compose.yml` (lecture seule, `cap_drop: ALL`, réseaux séparés) |
| 4.2 Failles, modèle de menace | ✅ | [`docs/FAILLES.md`](docs/FAILLES.md) (12 failles avant correction), [`docs/MODELE-MENACES.md`](docs/MODELE-MENACES.md) (STRIDE), [`docs/CORRECTIONS.md`](docs/CORRECTIONS.md) |
| 4.3 Pipeline avec étape bloquante | ✅ | [`.github/workflows/security.yml`](.github/workflows/security.yml), [`docs/POLITIQUE-BLOCAGE.md`](docs/POLITIQUE-BLOCAGE.md) |
| 4.4 Gestion des secrets | ✅ | `backend/src/config.ts`, `.env.example`, `k8s/deployer.sh` ; secret v1 révoqué puis purgé de l'historique ([`docs/CORRECTIONS.md`](docs/CORRECTIONS.md), étape 13) |
| 4.5 Kubernetes durci + admission | ✅ | [`k8s/`](k8s/) : Pod Security `restricted`, RBAC, NetworkPolicy (refus par défaut), Kyverno en `Enforce` |
| 4.6 DAST authentifié | ✅ | [`dast/`](dast/) et job `dast` du pipeline : ZAP v1 = 2 alertes High, v2 = 0 |
| 4.7 Observabilité et réponse à incident | ✅ | [`observabilite/`](observabilite/) (Prometheus, Loki, Alloy, Grafana, 4 alertes), [`docs/REPONSE-INCIDENT.md`](docs/REPONSE-INCIDENT.md) |

## Le pipeline de sécurité

Chaque push et chaque Pull Request passe par 6 contrôles. Le job **« Porte de sécurité »** les regroupe : il est obligatoire pour fusionner dans `main`.

| Contrôle | Outil | v1 → v2 |
|---|---|---|
| Secrets (tout l'historique, `--redact`) | Gitleaks | 1 secret → 0 |
| Analyse statique | Semgrep (8 règles du projet) | 10 résultats → 0 |
| Dépendances + fichiers de déploiement | Trivy fs / Trivy config | lodash 4.17.15 HIGH, conteneurs root → 0 |
| Images | Trivy image + vérification non-root | `node:22` en root → images durcies |
| Tests de sécurité | Vitest + PostgreSQL (20 tests) | 14 échecs → 20/20 |
| DAST authentifié, après déploiement | OWASP ZAP | 2 High → 0 |

## Arborescence

```
helpdesk-sentinel/
├── backend/                API Express 5 (TypeScript) + PostgreSQL 16, 20 tests de sécurité
├── frontend/               React 19 + Vite + Tailwind (10 écrans), servi par nginx non-root
├── docker-compose.yml      base + migration + API + interface (seule l'interface publie un port)
├── .github/workflows/      pipeline de sécurité (GitHub Actions)
├── .semgrep/ .gitleaks.toml .trivyignore.yaml   règles et exceptions documentées
├── dast/                   scan OWASP ZAP authentifié et rapports v1 / v2
├── k8s/                    manifestes Kubernetes durcis, Kyverno, scripts de déploiement et de démo
├── observabilite/          Prometheus, Loki, Alloy, Grafana
└── docs/                   failles, corrections, modèle de menace, politique de blocage, incident, démo
```

## Démarrage rapide (v2, Docker)

```bash
cp .env.example .env        # remplir les 3 valeurs (openssl rand -base64 32)
docker compose up -d --build
docker compose --profile seed run --rm seed   # comptes de démo, mot de passe = SEED_PASSWORD du .env
```

Interface : http://localhost:8080. L'API et la base ne publient aucun port.

En HTTP local, `COOKIE_SECURE=false` (valeur par défaut du compose). À passer à `true` dès que l'application est servie en HTTPS.

Autres environnements :
- **Kubernetes (Minikube + Calico + Kyverno)** : `./k8s/deployer.sh`, puis `./k8s/demo-securite.sh`. Voir [`k8s/README.md`](k8s/README.md).
- **Observabilité** : voir [`observabilite/README.md`](observabilite/README.md).
- **Scan ZAP** : voir [`dast/README.md`](dast/README.md).
- **Tests de sécurité** : `cd backend && npm ci && npm test` (une base PostgreSQL et un `JWT_SECRET` d'au moins 32 caractères sont nécessaires).

## Limites connues

- Le DAST du pipeline et la pile d'observabilité tournent sur l'instance Docker Compose, pas dans le cluster Kubernetes.
- Sur Kubernetes, l'accès se fait par `port-forward` en HTTP : pas d'Ingress ni de TLS.
- La détection repose sur des motifs connus : une attaque inédite et réussie ne déclencherait pas d'alerte.
- Un pipeline vert ne prouve pas l'absence de faille : ZAP ne voit que 3 des 12 failles, et les tests ne couvrent que les attaques écrites.

Démo de soutenance : [`docs/DEMO.md`](docs/DEMO.md).

> Les secrets de ce dépôt sont des secrets de test. Le vrai `.env` n'est jamais commité.
