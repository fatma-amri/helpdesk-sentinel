#!/usr/bin/env bash
# Déploie HelpDesk Sentinel v2 sur Minikube, avec Kyverno, RBAC, Pod Security et NetworkPolicy.
# Usage (depuis la racine du dépôt) :  ./k8s/deployer.sh
set -euo pipefail
cd "$(dirname "$0")/.."
KYVERNO_VERSION=v1.13.4

[[ -f .env ]] || { echo "Fichier .env introuvable à la racine du dépôt."; exit 1; }
set -a; . ./.env; set +a
: "${POSTGRES_PASSWORD:?manquant dans .env}" "${JWT_SECRET:?manquant dans .env}" "${SEED_PASSWORD:?manquant dans .env}"

echo "== 1/8 Minikube (CNI Calico, pour que les NetworkPolicy soient appliquées)"
if ! minikube status >/dev/null 2>&1; then
  minikube start --cni=calico --memory=4096 --cpus=2
fi

echo "== 2/8 Kyverno $KYVERNO_VERSION"
if ! kubectl get namespace kyverno >/dev/null 2>&1; then
  kubectl create -f "https://github.com/kyverno/kyverno/releases/download/$KYVERNO_VERSION/install.yaml"
fi
kubectl -n kyverno wait --for=condition=Available deployment --all --timeout=300s

echo "== 3/8 Espace de noms (Pod Security « restricted »), RBAC, politiques Kyverno"
kubectl apply -f k8s/00-namespace.yaml -f k8s/10-rbac.yaml
# Le webhook de Kyverno met parfois une minute à répondre après le démarrage : on réessaie.
for i in $(seq 1 30); do
  kubectl apply -f k8s/politiques/kyverno-helpdesk.yaml && break
  echo "   Kyverno pas encore prêt, nouvel essai dans 10 s ($i/30)…"; sleep 10
done
kubectl wait --for=condition=Ready clusterpolicy --all --timeout=120s

echo "== 4/8 Secret Kubernetes créé depuis .env (jamais écrit dans un fichier du dépôt)"
kubectl -n helpdesk create secret generic helpdesk-secrets \
  --from-literal=POSTGRES_PASSWORD="$POSTGRES_PASSWORD" \
  --from-literal=DATABASE_URL="postgres://helpdesk:${POSTGRES_PASSWORD}@db:5432/helpdesk" \
  --from-literal=JWT_SECRET="$JWT_SECRET" \
  --from-literal=SEED_PASSWORD="$SEED_PASSWORD" \
  --dry-run=client -o yaml | kubectl apply -f -

echo "== 5/8 Images (construites par docker compose, puis copiées dans Minikube)"
docker compose build migrate web
minikube image load helpdesk-sentinel/api:local
minikube image load helpdesk-sentinel/web:local

echo "== 6/8 Réseau (tout refusé par défaut) et base de données"
kubectl apply -f k8s/60-networkpolicies.yaml
kubectl apply -f k8s/20-base-de-donnees.yaml
kubectl -n helpdesk rollout status deployment/db --timeout=300s

echo "== 7/8 Migration puis données de démo"
kubectl -n helpdesk delete job migrate seed --ignore-not-found
kubectl apply -f k8s/40-job-migrate.yaml
kubectl -n helpdesk wait --for=condition=complete job/migrate --timeout=300s
kubectl apply -f k8s/41-job-seed.yaml
kubectl -n helpdesk wait --for=condition=complete job/seed --timeout=300s

echo "== 8/8 API et interface"
kubectl apply -f k8s/30-api.yaml -f k8s/50-web.yaml
kubectl -n helpdesk rollout status deployment/api --timeout=300s
kubectl -n helpdesk rollout status deployment/web --timeout=300s

kubectl -n helpdesk get pods,svc,networkpolicy
echo
echo "Déployé. Pour l'ouvrir depuis le Mac :"
echo "  kubectl -n helpdesk port-forward svc/web 8081:8080 --address 0.0.0.0"
echo "  puis ouvrir le port 8081 de la VM dans le navigateur"
