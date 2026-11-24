#!/usr/bin/env bash
# DAST authentifié avec OWASP ZAP.
# Usage :  ZAP_PASSWORD='mot-de-passe-de-démo' ./dast/lancer-zap.sh v2      (ou v1)
# À lancer UNIQUEMENT contre notre propre instance, sur la VM.
set -euo pipefail

LABEL="${1:-v2}"
CIBLE="${CIBLE:-http://localhost:8080}"
EMAIL="${ZAP_EMAIL:-fatma.amri@exemple.tn}"
MDP="${ZAP_PASSWORD:?Définir ZAP_PASSWORD (la valeur de SEED_PASSWORD)}"
DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DIR/rapports"
chmod 777 "$DIR/rapports"

echo "1/3 Connexion avec le compte $EMAIL…"
COOKIE=$(curl -s -o /dev/null -c - \
  -H 'Content-Type: application/json' -H 'X-Requested-With: sentinel' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$MDP\"}" \
  "$CIBLE/api/auth/login" | awk '$6=="sentinel_session"{print $7}')
if [[ -z "$COOKIE" ]]; then
  echo "Connexion impossible : vérifiez que l'application tourne, l'e-mail et le mot de passe."
  exit 1
fi
echo "    Session obtenue (valable 15 minutes)."

echo "2/3 Scan ZAP ($LABEL), environ 12 minutes…"
docker run --rm --network host \
  -e CIBLE="$CIBLE" -e LABEL="$LABEL" \
  -v "$DIR/plan-zap.yaml:/zap/plan-zap.yaml:ro" \
  -v "$DIR/rapports:/zap/wrk:rw" \
  zaproxy/zap-stable zap.sh -cmd -port 8090 -autorun /zap/plan-zap.yaml \
  -config replacer.full_list\(0\).description=session \
  -config replacer.full_list\(0\).enabled=true \
  -config replacer.full_list\(0\).matchtype=REQ_HEADER \
  -config replacer.full_list\(0\).matchstr=Cookie \
  -config replacer.full_list\(0\).regex=false \
  -config replacer.full_list\(0\).replacement="sentinel_session=$COOKIE" \
  -config replacer.full_list\(1\).description=anti-csrf \
  -config replacer.full_list\(1\).enabled=true \
  -config replacer.full_list\(1\).matchtype=REQ_HEADER \
  -config replacer.full_list\(1\).matchstr=X-Requested-With \
  -config replacer.full_list\(1\).regex=false \
  -config replacer.full_list\(1\).replacement=sentinel \
  || echo "    (ZAP a terminé avec un code non nul : lisez le rapport.)"

echo "3/3 Résumé des alertes ($LABEL) :"
if [[ -f "$DIR/rapports/zap-$LABEL.json" ]]; then
  grep -o '"riskdesc": *"[^"]*"' "$DIR/rapports/zap-$LABEL.json" | sed 's/.*: *"//; s/"$//' | sort | uniq -c | sort -rn
  echo "Rapport complet : dast/rapports/zap-$LABEL.html"
else
  echo "Pas de rapport JSON : regardez la sortie de ZAP ci-dessus."
fi
