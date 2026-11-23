# Kubernetes durci — HelpDesk Sentinel v2 sur Minikube

La v2 tourne sur Kubernetes avec **cinq couches de protection** qui se complètent. Chacune est vérifiable en direct par `demo-securite.sh`.

| Couche | Fichier | Ce qu'elle garantit |
|---|---|---|
| **Pod Security Admission** (`restricted`) | `00-namespace.yaml` | Kubernetes lui-même refuse tout pod root, privilégié ou sans profil seccomp dans l'espace `helpdesk` |
| **securityContext** | `20` à `50` | Chaque conteneur : non-root (uid 70, 65532 ou 101), système de fichiers en **lecture seule**, **aucune capacité Linux**, pas d'élévation de privilèges, seccomp `RuntimeDefault`, limites CPU et mémoire |
| **RBAC** | `10-rbac.yaml` | Un compte de service par composant, **sans aucun droit** et sans jeton monté. Un rôle « exploitant » en lecture seule : pas de secrets, pas d'`exec`, pas de modification |
| **NetworkPolicy** | `60-networkpolicies.yaml` | **Tout refusé par défaut**. Seuls passent : navigateur → web:8080 → api:3000 → db:5432, le DNS, et l'HTTPS sortant de l'API vers Internet (jamais vers le réseau interne) |
| **Kyverno** (mode Enforce) | `politiques/kyverno-helpdesk.yaml` | 5 politiques : refuser root, refuser les privilèges, exiger la lecture seule, exiger des limites, n'accepter que nos images (`helpdesk-sentinel/*`) et `postgres:16-alpine` |

Les secrets (mot de passe de la base, clé JWT) sont créés dans un **Secret Kubernetes** à partir du `.env` de la VM. Ils ne sont jamais écrits dans un fichier du dépôt.

## Vérifié avant livraison

- `kubeconform` (Kubernetes 1.31) : **22 ressources valides, 0 erreur**.
- `kyverno apply` (CLI 1.13.4) : nos 5 composants **passent** les 5 politiques (25 vérifications OK). Un déploiement `nginx` ordinaire est **refusé 5 fois**, avec un message clair pour chaque règle.
- **Non testé hors de la VM** : le démarrage réel sur Minikube. Le premier lancement sur la VM est le vrai test.

## Déployer

Prérequis : la v2 sur `main`, le fichier `.env` à la racine, `minikube` et `kubectl` installés.

```bash
cd ~/helpdesk-sentinel
docker compose down                       # libère la mémoire (la VM a 7,7 Go)
chmod +x k8s/*.sh
./k8s/deployer.sh
```

Le premier lancement dure 5 à 10 minutes : démarrage de Minikube avec Calico, installation de Kyverno, puis des images. À la fin, tous les pods de `helpdesk` doivent être `Running`, et `migrate` et `seed` `Completed`.

**Ouvrir l'application depuis le Mac :**
```bash
kubectl -n helpdesk port-forward svc/web 8081:8080 --address 0.0.0.0
```
Puis ouvrez `http://192.168.26.190:8081`.

## Démontrer

```bash
./k8s/demo-securite.sh
```

Chaque test affiche le résultat **attendu** puis le résultat **réel** :

1. Kyverno refuse un déploiement `nginx` (root, sans limites, image non autorisée).
2. Pod Security refuse un pod privilégié.
3. Le compte `exploitant` peut lire pods et journaux, mais **pas** les secrets, ni `exec`, ni supprimer.
4. `web` tourne en uid 101, ne peut pas écrire sur son disque, et l'API n'a même pas de shell.
5. `web` joint l'API, mais **ni web ni un pod extérieur** ne joignent la base.

Faites une capture de chaque bloc : ce sont les preuves du rapport.

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| Un pod reste en `CreateContainerConfigError` | Le Secret manque | Relancer `./k8s/deployer.sh` (étape 4) |
| `ErrImageNeverPull` | Images absentes de Minikube | `minikube image load helpdesk-sentinel/api:local` (idem pour `web`) |
| `db` en `CrashLoopBackOff` avec « permission denied » | Droits du volume | `kubectl -n helpdesk logs deploy/db`, et m'envoyer le résultat |
| Le test 5 affiche « OUVERT » | Minikube lancé sans Calico | `minikube delete && ./k8s/deployer.sh` |
| `kubectl create -f …install.yaml` échoue | Réseau de la VM | Télécharger `install.yaml` de Kyverno v1.13.4 depuis GitHub sur le Mac et le copier sur la VM |
| La VM rame | Mémoire insuffisante | `docker compose down` et arrêter l'observabilité pendant la démo |

## Limites connues (pour le rapport)

- **Pas de signature d'image** : Kyverno contrôle le **nom** de l'image, pas sa signature (Cosign). Une image malveillante nommée `helpdesk-sentinel/…` serait acceptée.
- **Secrets Kubernetes encodés, pas chiffrés** : ils sont en base64 dans etcd. En production, on activerait le chiffrement au repos ou un gestionnaire externe (Vault, Sealed Secrets).
- **Une seule réplique**, aucune haute disponibilité, et pas d'Ingress TLS : l'accès se fait par `port-forward` en HTTP.
- **La sortie HTTPS de l'API est ouverte vers tout Internet** (pour la capture par URL). Le filtrage fin des domaines reste fait par l'application (faille n°12), car une NetworkPolicy ne filtre pas par nom de domaine.
