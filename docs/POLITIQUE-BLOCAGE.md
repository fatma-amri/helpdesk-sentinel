# Politique de blocage du pipeline de sécurité

Projet DevSecOps · HelpDesk Sentinel · Fatma Amri, Omar Allagui, Hamdi Chouchen
Pipeline : `.github/workflows/security.yml` (GitHub Actions)

## Principe

Le code n'entre dans `main` que si **tous** les contrôles de sécurité sont verts. Le job final **« Porte de sécurité »** regroupe les 5 contrôles. Il est déclaré comme *required status check* dans la protection de la branche `main` : une Pull Request rouge ne peut pas être fusionnée.

On bloque sur ce qui est **grave et corrigeable**, et on garde le reste en rapport. Un pipeline qui bloque sur tout finit contourné par l'équipe. Un pipeline qui ne bloque sur rien ne sert à rien.

## Ce qui bloque, et pourquoi

| Contrôle | Outil | Bloque si… | Justification |
|---|---|---|---|
| Secrets | Gitleaks, sur **tout l'historique** | au moins 1 secret trouvé | Un secret publié est compromis, quelle que soit sa « gravité ». On scanne l'historique : supprimer le fichier ne suffit pas, il faut révoquer puis purger. |
| SAST | Semgrep, règles du projet (`.semgrep/helpdesk.yml`) | au moins 1 résultat de sévérité ERROR | Les 8 règles ciblent exactement nos classes de failles (SQL, XSS, path traversal, SSRF, JWT, cookie, mass assignment, fuite de pile). Elles ont été testées : **10 résultats sur v1, 0 sur v2**, sans faux positif connu. |
| Dépendances | Trivy fs | vulnérabilité **HIGH ou CRITICAL** avec **un correctif disponible** | Si un correctif existe, mettre à jour coûte peu. Si aucun correctif n'existe, bloquer ne ferait qu'arrêter l'équipe sans rien améliorer : la CVE reste visible dans le rapport et suivie. |
| IaC | Trivy config (Dockerfiles, manifestes Kubernetes) | erreur de configuration HIGH ou CRITICAL | Exemples : conteneur en root, pod privilégié. Ce sont des réglages qui se corrigent en une ligne. |
| Images | Trivy image + vérification de l'utilisateur | CVE HIGH/CRITICAL corrigeable dans l'image **ou** image API qui tourne en root | L'image est ce qui tourne réellement. Une image de base à jour suffit en général à repasser au vert. |
| Tests | Vitest + PostgreSQL | au moins 1 test de sécurité en échec | Les 20 tests rejouent les attaques de `docs/FAILLES.md`. Un test rouge signifie qu'une faille est revenue (régression). |

## Ce qui ne bloque pas (rapport seulement)

| Élément | Pourquoi il ne bloque pas | Ce qu'on en fait |
|---|---|---|
| Règles Semgrep publiques (`p/owasp-top-ten`, `p/typescript`, `p/nodejsscan`) | Elles sont génériques, avec plus de faux positifs, et ne sont pas encore triées sur notre code | Rapport `rapports-semgrep` revu à chaque sprint. Une règle utile et sans faux positif peut passer dans les règles bloquantes. |
| CVE MEDIUM / LOW | Trop nombreuses pour bloquer sans paralyser l'équipe | Visibles dans les rapports JSON. Les corriger lors des mises à jour régulières. |
| CVE sans correctif (`--ignore-unfixed`) | Aucune action possible tant qu'il n'y a pas de correctif | Restent dans le rapport complet. On vérifie s'il existe un contournement. |

Tous les rapports complets, toutes sévérités confondues, sont joints à chaque exécution du pipeline (onglet *Actions* → l'exécution → *Artifacts*).

## Exceptions

Une exception sert à débloquer un cas **justifié**, jamais à cacher un problème. Règles :

1. **Une date d'expiration obligatoire, de 30 jours maximum.** Après cette date, l'exception tombe et le pipeline redevient rouge.
2. **Une justification écrite et un responsable nommé** dans le fichier lui-même.
3. **Une revue par un autre membre de l'équipe** : l'exception passe par une Pull Request, jamais par un commit direct sur `main`.

Où les déclarer :

| Outil | Fichier | Format |
|---|---|---|
| Trivy | `.trivyignore.yaml` | `id`, `paths`, `statement` (justification et responsable), `expired_at` |
| Semgrep | dans le code | `// nosemgrep: <id-de-règle> -- <justification> (responsable, expire le JJ/MM/AAAA)` |
| Gitleaks | `.gitleaks.toml` (allowlist) | uniquement pour des **valeurs d'exemple** (`*.example`), jamais pour un vrai secret |

Un vrai secret détecté **ne fait jamais l'objet d'une exception**. On le révoque (rotation), puis on le purge de l'historique.

## Exception en vigueur

| Outil | Élément | Justification | Expire |
|---|---|---|---|
| Gitleaks | fichiers `*.env*.example` | Modèles de configuration avec des valeurs fictives à remplacer | permanente (aucun vrai secret autorisé dans ces fichiers, vérifié en revue) |

## Résultat attendu

| Version | Gitleaks | Semgrep | Trivy fs | Trivy config | Images | Tests | Porte |
|---|---|---|---|---|---|---|---|
| `v1-vulnerable` | ❌ secret dans `config.ts` | ❌ 10 résultats | ❌ lodash 4.17.15 | ❌ conteneurs en root | ❌ `node:22`, root | ❌ 14/20 | ❌ |
| `v2-secured` | ✅ | ✅ | ✅ | ✅ | ✅ (à confirmer sur le runner) | ✅ 20/20 | ✅ |

Vérifié localement : Gitleaks, Semgrep (règles du projet), `npm audit` et les tests. Les étapes Trivy n'ont pas pu être exécutées hors de GitHub. Leur résultat sur v2 est à confirmer au premier passage du pipeline.
