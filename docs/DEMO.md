# Scénario de démo — HelpDesk Sentinel

Durée cible : **12 minutes**, puis questions. Le cahier des charges demande trois preuves en direct : **le pipeline qui bloque, l'application durcie, une détection**. On ajoute Kyverno, qui se montre en 30 secondes.

| Temps | Partie | Qui | Preuve montrée |
|---|---|---|---|
| 0:00 | Présentation de l'application et des 12 failles | Fatma | Slides 1 à 4 |
| 2:00 | **Le pipeline bloque** une faille réintroduite | Fatma | PR rouge, fusion impossible |
| 4:30 | **L'application durcie** refuse les attaques de la v1 | Fatma | Injection SQL et IDOR refusées dans l'interface |
| 6:30 | **Kubernetes** : Kyverno et Pod Security refusent un pod non durci | Omar | Message de refus Kyverno |
| 8:30 | **Détection** : l'attaque apparaît dans Grafana, l'alerte se déclenche | Hamdi | Grafana, Prometheus *Alerts*, Loki |
| 10:30 | Réponse à incident : le compte piège | Hamdi | Incident ouvert, IP bannie |
| 11:30 | Ce que nos outils ne prouvent pas | Fatma | Slide « Partie critique » |

---

## Préparation (la veille, puis 30 min avant)

**La veille, une fois :** répéter le scénario **en entier**, chronomètre en main, sur la VM. Noter ce qui a cassé.

**30 minutes avant :**

```bash
# Sur la VM
cd ~/helpdesk-sentinel && git checkout main && git pull
docker compose up -d --build                     # v2 : api et db en « healthy »
docker compose -f observabilite/docker-compose.yml up -d
minikube status                                  # Running ; sinon : minikube start
kubectl -n helpdesk get pods                     # db, api, web en Running
kubectl get clusterpolicy                        # 5 politiques, READY = True
free -h                                          # garder au moins 1 Go libre
```

> La VM a 8 Go pour Docker Compose, la pile d'observabilité **et** Minikube. Si la mémoire manque pendant la répétition, faire la partie Kubernetes en premier, puis `minikube stop`.

**Onglets ouverts sur le Mac, dans cet ordre :**
1. GitHub : la PR de démo (voir partie 1), onglet *Checks*
2. L'application : `http://192.168.26.190:8080`, **déconnectée**
3. Grafana : `http://192.168.26.190:3001` → *HelpDesk Sentinel — Sécurité*, période « Last 15 minutes », rafraîchissement 10 s
4. Prometheus : `http://192.168.26.190:9090/alerts`
5. Les slides

**Deux terminaux SSH :** un pour Fatma et Hamdi (dépôt), un pour Omar (kubectl). Police agrandie (Ctrl +), fond clair.

**Le plan B :** une capture de chaque preuve dans `docs/preuves/`, ouverte dans un dossier à part. Si quelque chose ne répond pas en 20 secondes, on montre la capture et on continue. On ne dépanne jamais en direct.

---

## 1. Le pipeline bloque (Fatma, 2:30)

**À préparer 1 h avant** (le pipeline met quelques minutes) : on annule la correction de l'injection SQL sur une branche de démo.

```bash
cd ~/helpdesk-sentinel && git checkout main && git pull
git checkout -b demo/faille-reintroduite
git revert --no-edit $(git log --format=%h --grep "fix(n°1)" -1)
git push -u origin demo/faille-reintroduite
```
Ouvrir la PR vers `main` (**ne jamais la fusionner**), et attendre qu'elle soit rouge.

Si `git revert` signale un conflit (des commits suivants ont touché le même fichier) : `git revert --abort`, puis remettre la concaténation à la main dans la requête de recherche de tickets, en reprenant la ligne marquée `FAILLE n°1 (v1)` dans le tag `v1-vulnerable` (`git show v1-vulnerable:<fichier>`).

**À dire et montrer :**
1. « Un développeur réintroduit par erreur l'injection SQL de la v1. » → montrer le diff de la PR : la requête paramétrée redevient une concaténation.
2. Onglet *Checks* : **Semgrep** et les **tests de sécurité** sont en échec. Ouvrir le job des tests : la ligne du test d'injection SQL en rouge.
3. Bas de la PR : le bouton de fusion est **grisé** (« Required statuses must pass »). « Ce code ne peut pas atteindre `main`. »
4. Une phrase sur la politique : Critical ou High = build cassé ; une exception n'existe que dans `.trivyignore.yaml`, avec une justification et une **date d'expiration**.

**Après la soutenance :** fermer la PR et supprimer la branche (`git push origin --delete demo/faille-reintroduite`).

## 2. L'application durcie (Fatma, 2:00)

Dans le navigateur, se connecter en **client** (`fatma.amri@exemple.tn`).

1. **Injection SQL** : dans la recherche de « Mes tickets », taper `') OR 1=1--`. Sur la v1, cette recherche renvoyait **8 tickets de 5 clients** ; ici, rien d'autre que ses propres tickets.
2. **IDOR** : dans la barre d'adresse, ouvrir le ticket **1050**, qui appartient à un autre client. Réponse : **404**, pas 403 : l'attaquant n'apprend même pas que le ticket existe.
3. **Données masquées** : se reconnecter en **agent**, montrer un e-mail client masqué, puis cliquer pour l'afficher : « cet affichage est tracé dans le journal d'audit ».

Garder ces attaques : Hamdi va les retrouver dans Grafana.

## 3. Kubernetes et Kyverno (Omar, 2:00)

```bash
kubectl -n helpdesk get pods                                         # la v2 tourne, durcie
kubectl -n helpdesk create deployment test-root --image=nginx:1.27   # un déploiement « normal », non durci
```
**À montrer :** le message `admin webhook "validate.kyverno.svc-fail" denied the request`, avec **une ligne par politique** violée (limites CPU/mémoire, lecture seule, non-root, image…). « Le cluster refuse ce que le pipeline n'aurait pas vu. »

Si le temps le permet, deux preuves en une ligne chacune :
```bash
kubectl auth can-i get secrets -n helpdesk --as=<compte-exploitant>   # no
kubectl -n helpdesk exec deploy/api -- sh                            # échec : pas de shell dans l'image distroless
```
(Reprendre le nom exact du compte exploitant dans `k8s/demo-securite.sh`.)

## 4. La détection (Hamdi, 2:00)

1. Onglet **Grafana** : les attaques de la partie 2 sont déjà là. Montrer la courbe **sqli** et le compteur « Attaques détectées ».
2. Pour l'effet en direct, dans le terminal :
   ```bash
   for i in 1 2 3; do curl -s "http://localhost:8080/api/health?q=%27%20OR%201%3D1--" > /dev/null; done
   ```
   Attendre 15 à 30 s : le compteur monte de 3.
3. Onglet **Prometheus → Alerts** : `AttaqueDetectee` en **firing**.
4. Panneau *Journal des attaques détectées* : copier un `correlationId`, puis *Explore* → Loki :
   ```
   {app="helpdesk-sentinel"} |= "<correlationId>"
   ```
   « On retrouve toute la requête, de la réception à la réponse. Et aucun mot de passe ni e-mail en clair dans les journaux. »

## 5. Réponse à incident : le compte piège (Hamdi, 1:00)

⚠️ **À faire en dernier, et depuis le terminal de la VM, jamais depuis le navigateur du Mac** : l'IP qui touche le compte piège est bannie 1 h. Vérifier pendant la répétition que le navigateur du Mac fonctionne toujours après cette étape.

```bash
curl -s -H 'Content-Type: application/json' -H 'X-Requested-With: sentinel' \
  -d '{"email":"admin.backup@sentinel.local","password":"admin123"}' http://localhost:8080/api/auth/login
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/api/health     # refusé : IP bannie
```
**À montrer :** l'alerte critique `HoneytokenUtilise` dans Prometheus, puis l'incident et l'IP bannie dans le **Security Center** (connecté en admin, depuis le Mac). Puis, en une phrase, les 5 phases du plan (`docs/REPONSE-INCIDENT.md`) : « on détecte, on contient sans effacer les preuves, on corrige par une PR soumise au pipeline, on rétablit en rejouant l'attaque, on tire les leçons ».

Si le bannissement bloque la suite : `docker compose restart api` (le bannissement est en mémoire — c'est d'ailleurs une limite écrite dans le rapport).

## 6. Conclusion (Fatma, 0:30)

Slide « Partie critique » : SonarCloud était vert sur la v1 ; ZAP ne voit que 3 failles sur 12 ; nos tests ne couvrent que les attaques que nous avons écrites. « Un outil de sécurité n'a de valeur que si l'on sait pourquoi il est vert ou rouge. »

---

## Questions probables, et qui répond

| Question | Qui | Réponse courte |
|---|---|---|
| Pourquoi 404 et pas 403 sur l'IDOR ? | Fatma | Un 403 confirme que le ticket existe ; 404 ne révèle rien |
| Pourquoi la purge du secret ne suffit pas ? | Omar | Le secret a pu être copié avant : on **révoque d'abord** (nouveau secret, les anciens jetons renvoient 401), on purge ensuite |
| Kyverno et Pod Security, ce n'est pas redondant ? | Omar | Pod Security n'**avertit** que sur un Deployment ; Kyverno le **refuse** et couvre aussi les limites et les images |
| Une attaque inconnue serait-elle détectée ? | Hamdi | Pas forcément : la détection repose sur des motifs connus. Elle resterait souvent **bloquée** (requêtes paramétrées, CSP), mais pas forcément vue |
| Pourquoi ZAP n'a-t-il pas trouvé l'IDOR ? | Fatma | C'est de la logique métier : ZAP ne sait pas quel client a droit à quel ticket. Nos tests le couvrent |
| Le pipeline vert prouve que l'application est sûre ? | Tous | Non : il prouve que les contrôles configurés n'ont rien trouvé (section 7 du rapport) |
