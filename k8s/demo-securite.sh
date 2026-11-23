#!/usr/bin/env bash
# Démonstration des protections Kubernetes. Chaque test affiche ATTENDU puis le résultat réel.
set -uo pipefail
if ! kubectl -n helpdesk get deployment web api db >/dev/null 2>&1 || ! kubectl get clusterpolicy helpdesk-refuser-root >/dev/null 2>&1; then
  echo "L'application ou les politiques Kyverno ne sont pas déployées : lancez d'abord ./k8s/deployer.sh jusqu'au bout."
  exit 1
fi
NS=helpdesk
SA=system:serviceaccount:$NS:exploitant
titre() { echo; echo "=================== $1"; }

titre "1. Kyverno refuse un déploiement root, sans limites, image non autorisée"
echo "ATTENDU : refus (admission webhook « validate.kyverno.svc »)"
kubectl -n $NS create deployment test-root --image=nginx:1.27 2>&1 | head -12

titre "2. Pod Security « restricted » refuse un pod privilégié"
echo "ATTENDU : refus (violates PodSecurity \"restricted\")"
kubectl -n $NS run test-priv --image=nginx:1.27 --overrides='{"spec":{"containers":[{"name":"test-priv","image":"nginx:1.27","securityContext":{"privileged":true}}]}}' 2>&1 | head -6

titre "3. RBAC : le compte « exploitant » lit l'état, mais rien de plus"
for action in "get pods" "get pods --subresource=log" "get secrets" "create pods --subresource=exec" "delete deployments" "create pods"; do
  printf '%-36s → ' "$action"; kubectl auth can-i $action -n $NS --as=$SA 2>/dev/null
done
echo "ATTENDU : yes, yes, puis no partout"

titre "4. Conteneurs : non-root et système de fichiers en lecture seule"
echo "web  : $(kubectl -n $NS exec deploy/web -- id 2>&1)"
echo "ATTENDU : uid=101 (pas root)"
kubectl -n $NS exec deploy/web -- touch /test-ecriture 2>&1 | head -1
echo "ATTENDU : Read-only file system"
kubectl -n $NS exec deploy/api -- sh -c id 2>&1 | head -1
echo "ATTENDU : échec, l'image distroless de l'API n'a même pas de shell"

titre "5. NetworkPolicy : seuls les flux prévus passent"
echo -n "web → api:3000 (autorisé) : "
kubectl -n $NS exec deploy/web -- wget -qO- -T 5 http://api:3000/api/health 2>&1 | head -1
echo -n "web → db:5432  (interdit)  : "
kubectl -n $NS exec deploy/web -- nc -z -w 5 db 5432 >/dev/null 2>&1 && echo "OUVERT (problème !)" || echo "bloqué"
echo -n "pod extérieur → db:5432 (interdit) : "
kubectl run -n default sonde --image=busybox:1.36 --restart=Never --rm -i --quiet -- nc -z -w 5 db.helpdesk 5432 >/dev/null 2>&1 && echo "OUVERT (problème !)" || echo "bloqué"
echo "ATTENDU : {\"status\":\"ok\"}, puis bloqué, bloqué"
