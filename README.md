# HelpDesk Sentinel

> ⚠️ **Version `v1-vulnerable`** — application volontairement vulnérable (12 failles), pour le projet DevSecOps.
> **Ne jamais l'exposer sur Internet.** Liste détaillée des failles : [`docs/FAILLES.md`](docs/FAILLES.md).

Projet DevSecOps · ING-5-SSIR · TEK-UP University
Équipe : **Fatma Amri, Omar Allagui, Hamdi Chouchen**

Système de tickets (client / agent / admin) sécurisé sur tout son cycle de vie : code, build, conteneur, déploiement, détection.

```
helpdesk-sentinel/
├── frontend/            React + Vite + Tailwind + Framer Motion (10 écrans)
├── backend/             API Express + PostgreSQL, tests de sécurité, rejeu d'attaques
├── docker-compose.yml   base + migration + API + interface
└── .env.example         secrets à fournir (jamais commités)
```

## Démarrage rapide (Docker, v1)

```bash
docker compose up -d --build
docker compose --profile seed run --rm seed   # données de démo (mot de passe : Demo-Sentinel-2026!)
```

Interface : http://localhost:8080 · API exposée directement : http://localhost:3000 (faille n°11).

## Démarrage sans Docker

```bash
# Terminal 1 — API
cd backend && npm install && cp .env.example .env   # remplir
npm run db:migrate && SEED_PASSWORD='...' npm run db:seed && npm run dev

# Terminal 2 — interface branchée sur l'API
cd frontend && npm install && VITE_USE_MOCK=false npm run dev    # http://localhost:5173
```

`VITE_USE_MOCK=true` (par défaut) fait tourner l'interface seule, avec des données d'exemple.

## Où en est le projet

| Exigence du cahier des charges | État |
|---|---|
| 4.1 Application (backend, base, rôles, données sensibles) | ✅ |
| 4.1 Conteneur multi-étapes, base minimale, non-root | ✅ écrit (distroless + nginx non-root) — à construire sur vos machines |
| 4.2 Failles initiales (12) + STRIDE + OWASP | ⏳ branche `v1-vulnerable` à créer, documents à rédiger |
| 4.3 Pipeline avec étape de sécurité bloquante | ⏳ |
| 4.4 Gestion des secrets | ✅ côté code (variables d'environnement) — démo « révoquer puis purger » à faire |
| 4.5 Kubernetes durci + Kyverno | ⏳ |
| 4.6 DAST authentifié (ZAP) | ⏳ |
| 4.7 Journaux, métriques, détection, plan de réponse | ✅ côté application — Prometheus/Grafana/Loki à déployer |
