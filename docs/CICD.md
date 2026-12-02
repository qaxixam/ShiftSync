# ShiftSync CI/CD Guide (asaan alfaz mein)

## 1. CI/CD kya hai

- **CI (Continuous Integration):** har naye code ko computer khud check karta hai.
- **CD (Continuous Deployment):** check pass hone par code khud live ho jaata hai.

```
branch banao → code → push → Pull Request → checks → merge
                                                       ↓
                              live ← health check ← deploy ← checks dobara
```

## 2. Shabd

| Shabd | Matlab |
|---|---|
| Workflow | `.github/workflows/` ki ek `.yml` file: automatic kaam ki list |
| Job | Workflow ka ek hissa. Har job naye, khali computer par chalta hai |
| Step | Job ke andar ek kaam |
| Runner | Wo computer (yahan `ubuntu-latest`) |
| `uses:` | Kisi aur ka bana banaya action istemal karo |
| `run:` | Terminal command chalao |
| `needs:` | Pehle ye jobs pass hon |
| Secret | Chhupi hui value, jo logs mein `***` dikhti hai |
| Exit code | `0` = pass. Kuch aur = fail, aur job laal |

YAML mein **space ka bohot matlab hai**. Tab kabhi nahi, sirf space.

## 3. Kaunsi file, kyun

| File | Kaam | Isse kya hota hai |
|---|---|---|
| `.github/workflows/ci.yml` | Checks aur deploy | Kharab code live nahi jaata |
| `.github/workflows/security.yml` | Security scan | Khatarnak code ya library pakdi jaati hai |
| `.github/dependabot.yml` | Library updates | Purani libraries ke PR khud khulte hain |
| `vercel.json` | Vercel ki setting | Vercel `main` ko khud deploy nahi karta |
| `package.json` (`scripts`) | Commands ke naam | CI aur aapka computer ek hi command chalate hain |
| `package-lock.json` | Libraries ke exact version | `npm ci` har jagah same cheez lagata hai |
| `vitest.config.ts` | Test settings | Coverage ki kam se kam had |
| `tests/` | Tests | Checks inhi par chalte hain |
| `app/api/health/route.ts` | Health check | Deploy ke baad pata chalta hai app zinda hai |
| `.env.example` | Variable ke naam | Pata rehta hai kya set karna hai, values ke bina |
| `.gitignore` | Git kya na uthaye | `.env.local` aur `.vercel` GitHub par nahi jaate |

## 4. `ci.yml`

### Upar ka hissa

```yaml
name: CI
on: push
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}
```

- `name`: Actions tab mein dikhne wala naam.
- `on: push`: har push par chalao, har branch par.
- `group`: ek workflow aur ek branch ka ek group.
- `cancel-in-progress`: naya push aaye to purana run band karo, **lekin `main` par nahi**, kyunki deploy beech
  mein rokna khatarnak hai.

### `typecheck`, `lint`, `test`

Teeno ek saath (parallel) chalte hain.

```yaml
runs-on: ubuntu-latest
steps:
  - uses: actions/checkout@v7      # code runner par laao
  - uses: actions/setup-node@v4    # Node lagao
    with:
      node-version: 22
  - run: npm ci                    # libraries, lock file ke mutabiq
  - run: npm run typecheck         # (ya lint, ya test)
```

| Job | Pakadta hai |
|---|---|
| `typecheck` | Galat type, ghalat naam. `next typegen` pehle Next ki type files banata hai |
| `lint` | Bure patterns aur bekaar code |
| `test` | Chhote hisson ki galat logic |

`npm ci` aur `npm install` mein farq: `ci` lock file ko **jaisa hai waisa** lagata hai aur use badalta nahi.

### `build`

- `needs: [typecheck, lint, test]`: teeno pass hon tabhi.
- `env`: **nakli** `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`. Build ko database se judna nahi hota.
- `cache: npm`: download ki hui libraries yaad rakho.
- `actions/cache`: `.next/cache` bachao taaki agla build tez ho.
  - `key`: lock file aur code ka fingerprint.
  - `restore-keys`: exact na mile to milta julta purana cache lo.
- `npm run build`: production build.

### `integration`

Asli app, asli database ke saath.

- `timeout-minutes: 20`: atak jaye to band karo.
- `services`: `mongo:7` aur `redis:7-alpine` ke **temporary containers**. Run khatam, data khatam.
  - `ports`: runner se unhe pahunchne ka raasta.
  - `--health-cmd`: tayyar hone tak steps shuru nahi hote.
- `env`: ye local containers ke address. `BASE` = app ka address.

Steps:
1. `npm ci`, `npm run build`
2. `npm run seed`: demo data
3. **Start the app**: `nohup ... &` app ko peeche chalata hai, `server.log` mein output likhta hai. Phir loop
   30 second tak `/api/health` poochta hai. Jawab na aaye to log dikha kar fail.
4. `npm run test:api`: login, roles, claim, clock-in wagera.
5. `upload-artifact` with `if: failure()`: fail ho to `server.log` download ke liye bacha lo.

### `audit`

```yaml
- run: npm audit --omit=dev --audit-level=high
```

Production libraries mein **high** ya usse bura maloom masla ho to fail. `--omit=dev` = sirf wo libraries jo
live app mein jaati hain.

### `deploy`

```yaml
deploy:
  needs: [build, integration, audit]
  if: github.ref == 'refs/heads/main'
  env:
    VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
    VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}
```

- `needs`: ye pass hon tabhi. `build` khud `typecheck`, `lint`, `test` ka intezaar karta hai.
- `if`: sirf `main` par. Baaki branches par **Skipped**.
- `env`: kaunsa account aur kaunsa project.

```yaml
- run: npx --yes vercel@68 deploy --prod --token=${{ secrets.VERCEL_TOKEN }}
```

Vercel ka CLI code upload karta hai, Vercel par build hota hai (Vercel ke environment variables ke saath) aur
production ban jaata hai. `@68` = version fix.

```yaml
- name: Smoke test
  run: curl -fsS --retry 5 --retry-delay 5 --retry-all-errors https://shift-sync-drab.vercel.app/api/health
```

Live app se poochta hai "zinda ho?". `-f` = error status par fail, `--retry` = 5 baar aur koshish.

### `worker-image`

```yaml
worker-image:
  needs: [typecheck, lint, test]
  if: github.ref == 'refs/heads/main'
  permissions:
    contents: read
    packages: write
```

`worker.ts` hamesha chalne wala program hai, Vercel use nahi chala sakta. Is liye uski Docker image banti hai.

1. `docker login ghcr.io`: `GITHUB_TOKEN` se, jo GitHub har run par khud deta hai. Koi secret banana nahi padta.
2. `docker build`: do tags, commit ka number (rollback ke liye) aur `latest`.
3. `docker push --all-tags`: GitHub Container Registry mein rakhta hai.

`Dockerfile`:

| Line | Kyun |
|---|---|
| `FROM node:22-alpine` | Chhota Linux, Node 22 |
| `WORKDIR /app` | Kaam ka folder |
| `COPY package*.json` phir `RUN npm ci` | Code badle to libraries dobara download na hon |
| `COPY worker.ts tsconfig.json` | Sirf zaroori code |
| `USER node` | Root ke bina chale |
| `CMD node --import tsx worker.ts` | Band hone ka signal seedha worker ko mile |

`.dockerignore` mein `.env*` hai, taaki passwords image mein na jayein. Chalate waqt `--env-file` se dete hain.

### Worker AWS EC2 par

ECR aur OIDC wala raasta nahi liya, kyunki is account mein uske liye Paid plan zaroori tha. Is liye ek Ubuntu
EC2 server (Free plan credit) `ghcr.io` se image utha kar chalata hai.

Pehli baar:

```bash
sudo apt-get update && sudo apt-get install -y docker.io
nano worker.env          # sirf REDIS_URL=...
chmod 600 worker.env
sudo docker run -d --name worker --restart unless-stopped --env-file worker.env ghcr.io/qaxixam/shiftsync-worker:latest
```

Nayi image lagani ho (`main` par `worker-image` hara hone ke baad):

```bash
sudo docker pull ghcr.io/qaxixam/shiftsync-worker:latest
sudo docker rm -f worker
sudo docker run -d --name worker --restart unless-stopped --env-file worker.env ghcr.io/qaxixam/shiftsync-worker:latest
sudo docker logs worker
```

Rollback: `:latest` ki jagah purane commit wala tag likho.

**Kharcha:** server chalte hue credit khata hai. Zaroorat na ho to Stop karo.

## 5. `security.yml`

```yaml
on:
  push: { branches: [main] }
  pull_request:
  schedule:
    - cron: "0 3 * * 1"     # har Monday 03:00 UTC
permissions:
  contents: read            # kam se kam ijazat
```

(Asli file mein `push` do lines mein likha hai, matlab wahi hai.)

| Job | Kaam | Kab |
|---|---|---|
| `codeql` | **Aapke code** mein security galtiyan dhoondta hai | push (main), PR, Monday |
| `dependency-review` | PR mein **nayi** kharab library aayi to rokta hai | sirf PR |

`security-events: write`: CodeQL apne results GitHub ke Security tab mein likh sake.

**Cron kyun?** Code na badle tab bhi naye khatre maloom hote rehte hain.

## 6. `dependabot.yml`

```yaml
version: 2
updates:
  - package-ecosystem: npm              # app ki libraries
    directory: /
    schedule: { interval: weekly }
    open-pull-requests-limit: 5
  - package-ecosystem: github-actions   # workflow ke actions
    directory: /
    schedule: { interval: weekly }
```

Ye sirf `main` par maujood file se chalta hai.

**PR kaise sambhalein:** patch aur minor: checks hare hon to ek ek merge. Major (`9 → 10`): changelog padho,
alag branch par try karo.

## 7. `vercel.json`

```json
{ "git": { "deploymentEnabled": { "main": false } } }
```

Vercel GitHub se juda hua hai aur har push par khud deploy karta tha, checks ka intezaar kiye bina. Ye `main`
ke liye wo band karta hai. Baaki branches ke **preview** chalte rehte hain.

## 8. GitHub aur Vercel ki settings (code mein nahi hoti)

### Secrets: Repo → Settings → Secrets and variables → Actions

| Naam | Kahan se |
|---|---|
| `VERCEL_TOKEN` | vercel.com/account/tokens |
| `VERCEL_ORG_ID` | `npx vercel link` ke baad `.vercel/` folder mein `orgId` |
| `VERCEL_PROJECT_ID` | usi file mein project ka `id` |

Token expire hota hai. Expire ho to naya banao aur secret badlo.

### Branch rule: Settings → Branches → `main`

- Require a pull request before merging
- Approvals: off (akele developer ho to apna PR approve nahi kar sakte)
- Required checks: `typecheck`, `lint`, `test`, `build`, `integration`, `audit`, `codeql`, `dependency-review`

### Vercel → Settings → Environment Variables

`MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`. Preview ke liye **alag database** rakhna behtar hai, warna preview
asli data badal sakta hai.

### MongoDB Atlas → Network Access

Vercel ke IP badalte hain, is liye `0.0.0.0/0`. Password mazboot rakho.

## 9. Rozana ka kaam

```bash
git switch main
git pull
git switch -c meri-branch
# code likho
npm run check
git add <files>
git commit -m "kya badla"
git push -u origin meri-branch
```

Phir GitHub par PR → checks hare → Merge → Actions mein `deploy` dekho.

## 10. Kharab deploy ho jaye

1. Vercel → project → **Instant Rollback**: pichla version wapas.
2. Code theek karo: `git revert <commit>` ek nayi branch par, PR, merge.
3. Vercel mein **Undo Rollback** ya naye deployment ko **Promote**. Warna naye deploy live nahi honge.

Database ka data rollback se wapas **nahi** hota.

## 11. Kuch laal ho jaye

| Kya dikha | Kahan dekhein |
|---|---|
| `typecheck` / `lint` / `test` | Computer par wahi `npm run` command chalao |
| `build` | Log mein pehla error; naya env variable to nahi chahiye? |
| `integration` | `server-log` artifact download karo |
| `audit` | `npm audit`; library update karo |
| `deploy` par token error | Token expire ya secret galat |
| Smoke test `503` | Vercel ke env variables, Atlas Network Access, Redis |
| Smoke test pass, par site purani | Rollback undo nahi kiya |
| PR par conflicts (Dependabot) | PR par comment: `@dependabot rebase` |

## 12. Shuru se banana ho to tarteeb

1. `ci.yml` mein sirf `typecheck`
2. `lint` aur `test` jobs
3. `build` with `needs`
4. cache aur `concurrency`
5. `integration` with service containers
6. `audit`, `security.yml`, `dependabot.yml`, PR, branch rule
7. Secrets, `deploy`, smoke test, `vercel.json`

Har kadam par push karo, hara dekho, ek baar **jaan boojh kar todo** aur laal bhi dekho.

## 13. Abhi kya nahi hai

- Smoke test fail ho to **automatic rollback nahi** hota.
- `deploy` `codeql` ka intezaar nahi karta; wo sirf PR par merge rokta hai.
- CI `on: push` par chalti hai, is liye kisi aur ke **fork** se aaye PR par ye checks nahi chalenge.
- Smoke test ka URL file mein seedha likha hai.
- `typecheck`, `lint`, `test` jobs mein `cache: npm` nahi laga.
- Staging environment aur database migrations nahi hain.
- Worker EC2 par chalta hai, lekin **nayi image server tak khud nahi pahunchti** (haath se update, neeche dekho).
