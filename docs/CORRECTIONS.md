# Guide de correction — de `v1-vulnerable` à `v2-secured`

Projet DevSecOps · HelpDesk Sentinel · Fatma Amri, Omar Allagui, Hamdi Chouchen

Chaque faille de `docs/FAILLES.md` se corrige dans **sa propre branche, avec son propre commit et sa propre Pull Request**, relue par un autre membre. L'historique Git montre ainsi qui a corrigé quoi, ce que demande la fiche de contribution.

Les 12 corrections ont été **rejouées dans cet ordre** sur la v1. Les chiffres du tableau sont ceux mesurés après chaque correction, et l'état final est vérifié : **20/20 tests, 0 résultat Semgrep, 0 secret, 0 vulnérabilité high**.

## Ordre à respecter (il évite les conflits)

| # | Faille | Responsable | Branche | Fichiers touchés | Tests en échec après | Semgrep après |
|---|---|---|---|---|---|---|
| — | *v1 de départ* | | | | **14** | **10** |
| 1 | n°4 Élévation de rôle | Fatma | `fix/n04-elevation-role` | `routes/users.ts` | 13 | 9 |
| 2 | n°10 lodash vulnérable | Omar | `fix/n10-lodash` | `package.json`, `package-lock.json` | 13 | 9 (npm audit : 0 high) |
| 3 | n°1 Injection SQL | Fatma | `fix/n01-injection-sql` | `routes/tickets.ts` | 12 | 8 |
| 4 | n°3 IDOR | Fatma | `fix/n03-idor` | `routes/tickets.ts` | 11 | 8 |
| 5 | n°2 XSS | Fatma | `fix/n02-xss` | `ClientTickets.tsx`, `AgentInbox.tsx`, `richText.ts` supprimé | 11 ¹ | 5 |
| 6 | n°5 Secret en dur | Omar | `fix/n05-secrets` | `config.ts`, `docker-compose.yml`, `.env.example` | 11 | 5 (Gitleaks fichiers : 0) |
| 7 | n°6 Session | Omar | `fix/n06-session` | `lib/auth.ts`, `config.ts`, `app.ts` | 8 | 3 |
| 8 | n°9 Force brute | Hamdi | `fix/n09-force-brute` | `routes/auth.ts` | 5 | 3 |
| 9 | n°7 Upload | Hamdi | `fix/n07-upload` | `lib/files.ts`, `config.ts`, `routes/tickets.ts` | 3 | 3 |
| 10 | n°8 Path traversal | Hamdi | `fix/n08-path-traversal` | `routes/tickets.ts` | 3 | 2 |
| 11 | n°12 SSRF | Hamdi | `fix/n12-ssrf` | `routes/tickets.ts`, `config.ts` | 2 | 1 |
| 12 | n°11 Configuration | Omar | `fix/n11-configuration` | `app.ts`, Dockerfiles, `nginx.conf`, compose | **0 (20/20)** | **0** |
| 13 | n°5 (suite) Rotation + purge de l'historique | Omar | — (voir plus bas) | historique Git | — | Gitleaks historique : **0** |

¹ Le test XSS vérifie aussi l'en-tête CSP de l'API, qui n'arrive qu'avec la correction n°11. Le code XSS est pourtant bien corrigé ici : Semgrep perd ses 3 résultats `react-html-non-echappe`.

**Règle :** on commence une correction seulement quand la précédente est **fusionnée** dans `securisation`. Deux corrections qui touchent des fichiers différents peuvent avancer en parallèle, mais on les fusionne dans l'ordre du tableau.

## Préparation (une seule fois)

Copiez le dossier `corrections/` sur la VM, à côté du dépôt :
```bash
# depuis le Mac
scp ~/Downloads/corrections.zip devsecops@192.168.26.190:~/
# sur la VM
cd ~ && unzip -o corrections.zip
```

Chacun doit committer **sous son propre nom**. Sur la VM partagée, ajoutez `--author` au commit (voir plus bas). Sur sa propre machine, `git config user.name` suffit.

## Déroulé pour UNE correction (exemple : n°4)

```bash
cd ~/helpdesk-sentinel
git checkout securisation && git pull                       # partir de la dernière version
git checkout -b fix/n04-elevation-role

git apply --3way ~/corrections/01-faille-n04.patch          # appliquer la correction
git diff                                                    # LIRE ce qui change, puis l'expliquer dans la PR

git add -A
git commit --author="Fatma Amri <fatma.amri@tek-up.de>" \
  -m "fix(n°4) : liste blanche stricte sur PATCH /users/me, tentative d'élévation tracée"
git push -u origin fix/n04-elevation-role
```

Ensuite, sur GitHub :
1. **Compare & pull request**, avec pour base **`securisation`** (et non `main`).
2. Remplissez le modèle de PR : faille, cause, correction, preuve.
3. Ajoutez un **reviewer**, c'est-à-dire un autre membre.
4. Le pipeline tourne : vérifiez que le nombre de tests en échec correspond au tableau.
5. Le reviewer **approuve**, puis on clique sur **Merge**.

**Ne vous contentez pas d'appliquer le patch.** Chacun doit pouvoir expliquer sa correction à l'oral, c'est noté individuellement. Le `git diff` et les explications ci-dessous sont faits pour ça.

---

## Ce que change chaque correction, et pourquoi

### n°4 — Élévation de rôle (`01-faille-n04.patch`, Fatma)
- **Avant :** chaque champ du corps devenait une colonne SQL, donc `{"role":"admin"}` était accepté.
- **Après :** le corps est validé par le schéma zod `profileBody`, en mode **`.strict()`** : seuls `name`, `notifyByEmail`, `currentPassword` et `newPassword` passent. Un champ inconnu donne un **400**, et un champ sensible (`role`, `id`, `status`) déclenche l'événement `role_escalation`. Le changement de mot de passe incrémente `token_version`, ce qui déconnecte les autres sessions.
- **Pourquoi ça marche :** c'est une liste blanche (on décrit ce qui est permis) plutôt qu'une liste noire (essayer de deviner ce qui est interdit).
- **Effet de bord utile :** `lodash` n'est plus importé, ce qui prépare la n°10.

### n°10 — lodash vulnérable (`02-faille-n10.patch`, Omar)
- **Avant :** `lodash 4.17.15`, 4 CVE HIGH selon Trivy.
- **Après :** la dépendance est **supprimée**, car elle n'est plus utilisée.
- **Pourquoi :** la meilleure mise à jour est souvent la suppression. Moins de dépendances, c'est moins de surface d'attaque.
- **Vérifier :** `cd backend && npm audit --omit=dev` affiche `found 0 vulnerabilities`.

### n°1 — Injection SQL (`03-faille-n01.patch`, Fatma)
- **Avant :** `` ILIKE '%${q}%' ``, le texte de l'utilisateur était collé dans le SQL.
- **Après :** `ILIKE $1`, avec la valeur passée **à part** dans `params`. Les caractères `%` et `_` sont échappés, et la longueur limitée à 100.
- **Pourquoi ça marche :** avec un paramètre lié, PostgreSQL reçoit le code SQL et les données séparément. La donnée ne peut plus jamais devenir du code.

### n°3 — IDOR (`04-faille-n03.patch`, Fatma)
- **Avant :** `loadTicket` chargeait le ticket demandé sans vérifier à qui il appartient.
- **Après :** si l'utilisateur est un client et que le ticket ne lui appartient pas, la réponse est **404** et l'événement `idor` est journalisé.
- **Pourquoi 404 et non 403 :** avec un 403, l'attaquant apprendrait que le ticket existe. Avec un 404, il n'apprend rien.

### n°2 — XSS (`05-faille-n02.patch`, Fatma)
- **Avant :** `dangerouslySetInnerHTML` avec un HTML fabriqué à partir du message.
- **Après :** `{m.body}`. React **échappe** automatiquement le texte, donc `<img onerror>` s'affiche comme du texte et ne s'exécute pas. Le fichier `richText.ts` est supprimé.
- **Défense en profondeur :** la CSP stricte (correction n°11) bloquerait aussi un script injecté.

### n°5 — Secret en dur (`06-faille-n05.patch`, Omar)
- **Avant :** un secret JWT et un mot de passe de base dans le code et le compose.
- **Après :** `required('JWT_SECRET')` et `required('DATABASE_URL')`. **Pas de valeur par défaut** : l'API refuse de démarrer si une variable manque, ou si le secret fait moins de 32 caractères. Le compose lit `.env`.
- **À faire juste après la fusion, sur la VM** (c'est la partie « révoquer ») :
  ```bash
  cd ~/helpdesk-sentinel
  cat > .env <<EOF
  POSTGRES_PASSWORD=$(openssl rand -hex 24)
  JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
  SEED_PASSWORD=<nouveau mot de passe de démo>
  EOF
  chmod 600 .env
  ```
  Ces secrets sont **neufs**. Le secret publié dans Git n'est plus accepté nulle part : un jeton forgé avec lui renvoie maintenant **401**. Pensez à le montrer en démo.
- La **purge de l'historique** se fait à la fin (étape 13).

### n°6 — Session (`07-faille-n06.patch`, Omar)
- **Avant :** cookie lisible par JavaScript, valable 30 jours, rôle lu dans le jeton, `jwt.verify` sans algorithme imposé.
- **Après :**
  - un cookie **`HttpOnly` et `SameSite=Strict`**, limité à `/api` ;
  - **15 minutes** avec renouvellement glissant ;
  - **`HS256` imposé** et émetteur vérifié ;
  - l'utilisateur est **relu en base à chaque requête** : un compte bloqué ou rétrogradé perd l'accès immédiatement, grâce à `token_version` ;
  - **anti-CSRF** : l'en-tête `X-Requested-With: sentinel` est obligatoire pour toute requête qui modifie des données.

### n°9 — Force brute (`08-faille-n09.patch`, Hamdi)
- **Avant :** essais illimités, et deux messages différents selon que l'adresse existe ou non.
- **Après :**
  - **verrouillage du compte après 5 essais**, pour 15 minutes ;
  - **limite de 30 requêtes par IP** sur 15 minutes ;
  - **un seul message** (« Adresse e-mail ou mot de passe incorrect »), avec un temps de réponse identique grâce à un haché factice ;
  - le **honeytoken bannit l'IP** et ouvre un incident.

### n°7 — Upload (`09-faille-n07.patch`, Hamdi)
- **Avant :** l'API croyait le type annoncé par le navigateur et gardait le nom d'origine.
- **Après :** le type **réel** est lu dans les premiers octets du fichier (`%PDF-`, `89 50 4E 47`, `FF D8 FF`). Le fichier est stocké sous un **nom aléatoire (UUID)** avec la bonne extension, dans une limite de **5 Mo**. Un refus déclenche l'événement `upload_rejected`.

### n°8 — Path traversal (`10-faille-n08.patch`, Hamdi)
- **Avant :** `GET /files?name=../../etc/passwd`.
- **Après :** la route est supprimée et remplacée par `GET /attachments/:id`. On désigne le fichier par son **identifiant en base**, et l'accès est vérifié via le ticket (même règle que pour la n°3). `storedPath()` contrôle en plus que le chemin reste dans le dossier.
- **Pourquoi ça marche :** l'utilisateur ne fournit plus jamais de chemin.

### n°12 — SSRF (`11-faille-n12.patch`, Hamdi)
- **Avant :** `fetch()` sur n'importe quelle adresse fournie.
- **Après :** `checkScreenshotUrl()` exige le **https**, un **domaine autorisé** (`SCREENSHOT_ALLOWED_HOSTS`), pas d'identifiants ni de port exotique. Elle **résout le DNS et refuse toute IP interne** (127.x, 10.x, 169.254.x…). Ensuite, `fetch` est appelé **sans suivre les redirections**, avec un délai maximal de 5 s et une limite de 5 Mo.

### n°11 — Configuration (`12-faille-n11.patch`, Omar)
- **API :**
  - **helmet** avec une CSP `default-src 'none'` ;
  - plus de `X-Powered-By`, plus de CORS `*` ;
  - **erreurs génériques** : le détail reste dans les journaux, avec l'identifiant de corrélation ;
  - métriques déplacées sur le **port interne 9464**.
- **Images :** API en **distroless non-root** (4 étapes, ni shell ni outils de compilation), interface en **nginx-unprivileged** avec des en-têtes de sécurité.
- **Compose :** base et API **sans port publié**, réseaux séparés, conteneurs en **lecture seule**, `cap_drop: ALL`, `no-new-privileges`, limites de ressources.
- **À faire après la fusion, sur la VM :** `docker compose down -v && docker compose up -d --build && docker compose --profile seed run --rm seed`.

---

## Étape 13 — Purger le secret de l'historique (Omar, avec Fatma)

On le fait **une fois les 12 corrections fusionnées** : la règle est « révoquer d'abord, purger ensuite ». Tant que l'historique contient le secret, le Gitleaks du pipeline reste rouge.

1. **Prévenir l'équipe** : tout le monde pousse son travail, puis plus personne ne pousse.
2. Sur GitHub, dans **Settings → Rules**, désactivez **temporairement** `protection-main` et `protection-securisation` (Enforcement : Disabled), car on va réécrire l'historique.
3. Sur la VM :
   ```bash
   sudo apt install -y git-filter-repo        # ou : pip install git-filter-repo
   cd ~ && rm -rf purge && git clone --mirror git@github.com:fatma-amri/helpdesk-sentinel.git purge && cd purge
   printf '***SECRET-REVOQUE***==>***SECRET-REVOQUE***\n***SECRET-REVOQUE***==>***SECRET-REVOQUE***\n' > ../secrets.txt
   gitleaks detect --source . -c <(git show HEAD:.gitleaks.toml) ; echo "avant : $?"
   git filter-repo --replace-text ../secrets.txt
   gitleaks detect --source . -c <(git show HEAD:.gitleaks.toml) ; echo "après : $?"   # attendu : no leaks found, 0
   git remote add origin git@github.com:fatma-amri/helpdesk-sentinel.git
   git push --force --mirror origin
   rm ../secrets.txt
   ```
4. **Réactivez** immédiatement les deux règles.
5. **Chaque membre reclone le dépôt.** Les anciennes copies contiennent encore le secret et ne doivent plus être poussées.
   ```bash
   cd ~ && mv helpdesk-sentinel helpdesk-sentinel-ancien && git clone git@github.com:fatma-amri/helpdesk-sentinel.git
   cp helpdesk-sentinel-ancien/.env helpdesk-sentinel/ && rm -rf helpdesk-sentinel-ancien
   ```

Le tag `v1-vulnerable` est réécrit lui aussi : il montre maintenant `***SECRET-REVOQUE***`, ce qui est normal et prévu. La faille reste documentée dans `docs/FAILLES.md`.

**Limite à écrire dans le rapport :** la purge ne protège pas les copies déjà faites (clones, forks, caches). C'est pourquoi la **révocation** (étape n°5) passe toujours en premier : un secret publié doit être considéré comme compromis, purgé ou non.

## Étape 14 — PR finale vers `main`

1. Ouvrez une PR **`securisation` → `main`**.
2. La **Porte de sécurité** doit être **verte**, avec les 5 contrôles. C'est la preuve finale.
3. Après approbation, fusionnez, puis :
   ```bash
   git checkout main && git pull
   git tag -a v2-secured -m "Version sécurisée : 12 failles corrigées, pipeline vert"
   git push origin v2-secured
   ```

Gardez des **captures** de la PR finale verte et du tableau d'avancement, pour le rapport et les slides.
