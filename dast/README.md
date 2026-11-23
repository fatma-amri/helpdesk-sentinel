# DAST authentifié — OWASP ZAP

Le scan attaque l'application **en fonctionnement**, comme le ferait un attaquant, **connecté avec un vrai compte client**. Il complète les contrôles statiques du pipeline (Semgrep, Trivy), qui lisent le code sans l'exécuter.

⚠️ À lancer **uniquement contre notre propre instance**, sur la VM. Jamais contre une adresse publique.

## Fichiers

| Fichier | Rôle |
|---|---|
| `plan-zap.yaml` | Plan ZAP (Automation Framework) : points d'entrée de l'API, spider, analyse passive, attaques actives (8 min max), rapports HTML et JSON |
| `lancer-zap.sh` | Se connecte avec le compte client, récupère le cookie de session, lance ZAP (image Docker `zaproxy/zap-stable`) avec ce cookie et l'en-tête anti-CSRF ajoutés à chaque requête, puis résume les alertes |
| `rapports/` | Les rapports `zap-v1.*` et `zap-v2.*` |

## Comment l'authentification fonctionne

1. `curl` se connecte (`POST /api/auth/login`) avec `fatma.amri@exemple.tn` et récupère le cookie `sentinel_session`.
2. Le **Replacer** de ZAP ajoute à **chaque** requête `Cookie: sentinel_session=…` et `X-Requested-With: sentinel`. Sans eux, l'API répondrait 401 ou 403 et ZAP ne testerait que la page de connexion.
3. La déconnexion (`/api/auth/logout`) est exclue du scan, pour ne pas perdre la session.
4. La session dure **15 minutes**, donc le scan est limité à environ 12 minutes.

## Lancer

```bash
cd ~/helpdesk-sentinel
ZAP_PASSWORD='Demo-Sentinel-2026!' ./dast/lancer-zap.sh v2
```

Le mot de passe est celui de `SEED_PASSWORD` dans votre `.env`.

**Comparaison avec la v1** (à faire une seule fois, la v1 ne tourne jamais en même temps que la v2) :

```bash
cd ~/helpdesk-sentinel && docker compose down
git worktree add ~/v1-scan v1-vulnerable
cd ~/v1-scan
docker compose -p helpdesk-v1 up -d --build
docker compose -p helpdesk-v1 --profile seed run --rm seed
cd ~/helpdesk-sentinel
ZAP_PASSWORD='Demo-Sentinel-2026!' ./dast/lancer-zap.sh v1
# remettre la v2
cd ~/v1-scan && docker compose -p helpdesk-v1 down -v
cd ~/helpdesk-sentinel && git worktree remove --force ~/v1-scan
docker compose up -d && docker compose restart web
```

## Résultat d'un essai sur l'API v2 (local, sans nginx)

| Risque | Alerte | Analyse |
|---|---|---|
| Medium | CSP : `form-action` absent (pas de repli sur `default-src`) | Vrai constat, sans impact sur une API JSON. Correction : ajouter `formAction: ["'none'"]` dans helmet |
| Low | Application Error Disclosure : `GET /api/tickets/attachments/1` → **500** | **Vrai défaut trouvé par le DAST** : si le fichier d'une pièce jointe manque sur le disque, l'API répond 500 au lieu de 404. Le message reste générique (pas de pile), mais c'est un défaut de robustesse que ni Semgrep ni les tests n'avaient vu |
| Info | Requête d'authentification, fuzzing du User-Agent | Informatif |

Pendant ce scan, l'API a **détecté** les attaques de ZAP : 205 tentatives `sqli`, 20 `path_traversal`, 15 `xss`, 17 `idor`, 43 `forbidden`. Si l'observabilité tourne, le scan apparaît en direct dans Grafana, ce qui fait une bonne démonstration de « l'attaque détectée ».

## Ce que ZAP ne voit pas (pour la partie critique)

- **IDOR** : ZAP reçoit un 404 sur le ticket d'un autre client, mais il ne sait pas que l'accès aurait dû être refusé. Seuls nos tests (deux comptes) le vérifient.
- **Élévation de rôle** (`PATCH /users/me` avec `role`), **upload** (multipart), **SSRF** (URL dans un formulaire) : peu ou pas couverts par les règles automatiques.
- **CSRF** : on ajoute nous-mêmes l'en-tête anti-CSRF à chaque requête, donc cette protection n'est pas testée par ZAP.
- **Durée limitée** : 8 minutes d'attaques actives, à cause de la session de 15 minutes. Un scan complet demanderait une ré-authentification automatique.
