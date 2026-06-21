# Shopping List

A self-hosted, mobile-first shopping list for a household. There's no public
sign-up — an admin account creates each member. All lists are shared, so an item
added on one phone shows up on the others. Installable as a PWA (add to home
screen) for an app-like feel.

- **Frontend:** React 18 + TypeScript + Vite, TanStack Query, PWA (vite-plugin-pwa)
- **Backend:** FastAPI + SQLAlchemy + SQLite, JWT auth (per user), bcrypt hashing
- **Accounts:** admin-managed — the admin adds members from a Members screen
- **Languages:** 20 of the world's most spoken languages — each member picks their own (react-i18next), synced to their account across devices; right-to-left support for Arabic and Urdu
- **Appearance:** per-account light / dark / auto theme + six accent palettes, also synced across devices
- **Delivery:** one container — FastAPI serves the built SPA from the same origin
- **Security:** designed to stand on its own when exposed — auto-generated persistent signing key, httpOnly cookie sessions, login rate-limiting with lockout, forced first-login password change, session revocation, and a strict security-header/CSP set (see [Security](#security))
- **Target:** Raspberry Pi (arm64) under Docker, behind Traefik + Cloudflare Tunnel

---

## Quick start (Raspberry Pi / any Docker host)

```bash
# 1. Configure
cp .env.example .env
# That's enough to start. SECRET_KEY is optional — if you leave it blank the app
# generates a strong key on first run and saves it to the data volume, so it's
# stable across restarts. Optionally set ADMIN_USERNAME / ADMIN_PASSWORD in .env.

# 2. Build and run (builds the frontend, then the runtime image)
docker compose up -d --build

# 3. Find the admin password (only if you left ADMIN_PASSWORD blank)
docker compose logs shopping-list | grep -A2 "Created admin account"
# also saved to the data volume at /data/initial_admin_credentials.txt

# 4. Open http://<pi-ip>:8000 and sign in as the admin.
```

The admin account is created automatically on first run. When the password is
auto-generated, the admin **must set a new password on first login**. Then open
the **Members** screen (people icon, top right) and add an account for each
family member — set them a temporary password (they'll be prompted to change it
on their first login), or reset it later from the same screen. Only admins see
the Members screen; everyone else just signs in and uses the lists. You can mark
another member as an admin when you create them.

> **Note:** the image builds natively for whatever architecture you build it on,
> so running `docker compose up --build` on the Pi produces an arm64 image. The
> frontend build runs in a throwaway Node stage, so the final image stays small.

---

## Configuration

All settings come from `.env` (see `.env.example`).

| Variable                      | Required | Default                  | Purpose                                                                 |
| ----------------------------- | -------- | ------------------------ | ----------------------------------------------------------------------- |
| `SECRET_KEY`                  | no       | _(auto-generated)_       | Signs login tokens. If unset, a strong key is generated once and saved to `{DATA_DIR}/secret_key` (0600), stable across restarts. Set it explicitly to share a key across hosts or inject it from a secret manager. |
| `ADMIN_USERNAME`              | no       | `admin`                  | Username of the bootstrap admin created on first run.                   |
| `ADMIN_PASSWORD`              | no       | _(random, logged once)_  | Admin's password. If blank, a random one is generated, logged once, written to `{DATA_DIR}/initial_admin_credentials.txt`, and **must be changed on first login**. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no       | `43200` (30 days)        | How long a login stays valid. Revocation (password change / admin reset) cuts old sessions immediately regardless. |
| `TRUSTED_PROXY_COUNT`         | no       | `0`                      | Number of trusted reverse-proxy hops in front of the app, for correct client-IP detection in rate limiting. `0` = use the socket peer and ignore `X-Forwarded-For`. Behind **Traefik + cloudflared set `2`**; behind a single nginx, `1`. |
| `LOGIN_MAX_ATTEMPTS_PER_IP`   | no       | `10`                     | Failed logins allowed per IP within the window before a `429`.          |
| `LOGIN_IP_WINDOW_SECONDS`     | no       | `300`                    | Sliding window for the per-IP limit.                                    |
| `LOGIN_MAX_ATTEMPTS_PER_USER` | no       | `5`                      | Failed logins per username before a lockout kicks in.                   |
| `LOGIN_LOCKOUT_SECONDS`       | no       | `60`                     | Base per-username lockout; doubles with each further failure…           |
| `LOGIN_LOCKOUT_MAX_SECONDS`   | no       | `900`                    | …capped here (15 min).                                                  |
| `SECURITY_HEADERS`            | no       | `true`                   | Send CSP, `X-Frame-Options`, `X-Content-Type-Options`, etc. on every response. |
| `CONTENT_SECURITY_POLICY`     | no       | _(built-in)_             | Override the default CSP. Leave blank unless you add external origins.  |
| `ENABLE_HSTS`                 | no       | `false`                  | Send `Strict-Transport-Security`. Turn on **only** if the app is always reached over HTTPS (usually better set at your proxy). |
| `COOKIE_SECURE`               | no       | `auto`                   | Session-cookie `Secure` flag. `auto` = secure only over HTTPS (so plain-HTTP LAN access still works); `true`/`false` force it. |
| `COOKIE_SAMESITE`             | no       | `lax`                    | Session-cookie `SameSite`. `lax` is CSRF-safe for this same-origin app.  |
| `DATABASE_URL`                | no       | _(SQLite under DATA_DIR)_ | Full SQLAlchemy URL to use another database (e.g. Postgres). Blank uses the bundled SQLite. |
| `CORS_ORIGINS`                | no       | localhost:5173           | Extra allowed origins. Only needed for split-origin/dev setups.         |
| `DATA_DIR`                    | no       | `/data`                  | SQLite + secret + first-run credentials location (matches the compose volume). |

The admin account is seeded **only when the database is empty**. After that,
manage members from the in-app Members screen; changing `ADMIN_*` later has no
effect on an existing database.

---

## Security

This app is built to be exposed to the internet on its own. It still expects to
sit behind **HTTPS** — always terminate TLS at a reverse proxy (Cloudflare
Tunnel, Traefik, Caddy, nginx). Login tokens and passwords must never travel over
plain HTTP.

**What's built in**

- **Persistent signing key** — generated once and stored at `{DATA_DIR}/secret_key`
  (0600); sessions survive restarts with no configuration.
- **httpOnly cookie sessions** — the browser stores the JWT in an httpOnly,
  `SameSite=Lax` cookie (Secure auto-enabled over HTTPS), so JavaScript/XSS can't
  read the token, and `SameSite=Lax` blocks cross-site request forgery. The API
  also accepts a `Bearer` token, so scripts and CLI clients still work.
- **Login throttling** — per-IP sliding window plus per-username lockout with
  exponential backoff (returns `429` with `Retry-After`). Tune with the
  `LOGIN_*` variables.
- **Forced password change** — auto-generated admin passwords and any
  admin-created/reset account must set a new password on first login.
- **Session revocation** — changing a password (or an admin reset / account
  deletion) immediately invalidates that user's existing tokens.
- **Constant-time login** — a missing username spends the same work as a wrong
  password, so logins can't be used to enumerate accounts.
- **Security headers** — a strict `Content-Security-Policy` (same-origin only),
  `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, and `Cross-Origin-Opener-Policy` on every response.

**Set the proxy hop count.** Rate limiting keys on the client IP, so the app must
see the real one. Set `TRUSTED_PROXY_COUNT` to the number of proxies in front of
it — **`2` behind Traefik + cloudflared**, `1` behind a single nginx, `0` if
directly exposed. Too low and everyone shares one bucket; the app only trusts
`X-Forwarded-For` up to that many hops, so the value can't be spoofed.

**HSTS** is off by default (it would brick plain-HTTP access during local
testing). Prefer enabling it at your proxy; or set `ENABLE_HSTS=true` once you're
sure the app is only ever reached over HTTPS.

**Threat model / scope.** One instance is one household. There's no public
sign-up and no tenant isolation — every member can see and edit every list, by
design. For SSO, 2FA, or per-app access control, put a forward-auth proxy
(Authelia / Authentik) in front; that's the recommended path rather than building
it into the app. The login throttle is in-memory and per-process, so run a single
worker (the default).

### Reverse-proxy examples

Traefik labels ship commented in `docker-compose.yml`. Two common alternatives,
both giving you HTTPS in front of the app on `:8000`:

**Caddy** (automatic HTTPS) — `Caddyfile`:

```caddyfile
shopping.example.com {
    reverse_proxy localhost:8000
}
```

**nginx** (with TLS already configured):

```nginx
server {
    listen 443 ssl;
    server_name shopping.example.com;
    # ssl_certificate / ssl_certificate_key ...

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

With nginx as the only proxy, set `TRUSTED_PROXY_COUNT=1`. Add HSTS at the proxy
(e.g. `add_header Strict-Transport-Security "max-age=63072000; includeSubDomains" always;`).

---

## Exposing it (Traefik + Cloudflare Tunnel)

`docker-compose.yml` ships with the app on port `8000` and a commented Traefik
label block. To put it behind your existing reverse proxy: uncomment the
`labels` and `networks` sections, attach your external Traefik network, set the
`Host(...)` rule to your chosen hostname, and drop the `ports:` mapping so it's
only reachable through Traefik.

Because the SPA and API share one origin, there's no CORS or mixed-content setup
to worry about — it just works through the tunnel.

---

## Languages

The app ships with the 20 most-spoken languages (by total speakers, per Ethnologue):
English, Mandarin Chinese, Hindi, Spanish, Arabic, French, Bengali, Portuguese,
Russian, Urdu, Indonesian, German, Japanese, Nigerian Pidgin, Marathi, Telugu,
Turkish, Tamil, Cantonese, and Vietnamese.

Each member chooses their language under **Settings** (gear icon, top right); the
choice is saved to their account, so it follows them to any device. Before sign-in,
the login screen uses the browser's language (falling back to English).

A few implementation notes:

- **Right-to-left:** Arabic and Urdu flip the layout (`dir="rtl"` on `<html>`,
  driven by a set in `src/i18n/index.ts`). Directional spacing uses CSS logical
  properties so it mirrors automatically.
- **Fonts:** the bundled webfonts (Inter, Bricolage) cover Latin/Cyrillic/Greek.
  Non-Latin scripts (CJK, Arabic, Devanagari, Bengali, Telugu, Tamil) render with
  the device's system fonts — every phone ships these, and bundling them would add
  megabytes.
- **Graceful fallback:** any missing key in a pack falls back to English
  per-key, so a partial translation never breaks the UI.
- **Translation quality:** the major world languages are solid; the less
  widely-resourced packs (Bengali, Urdu, Marathi, Telugu, Tamil, Cantonese,
  Nigerian Pidgin) are a strong first pass and worth a native-speaker review
  before you lean on them.

**Adding or changing a language:** edit the JSON in `src/i18n/locales/`, then
register the code in `SUPPORTED_LANGUAGES`, `LANGUAGE_NAMES`, and `resources` in
`src/i18n/index.ts` (add to `RTL_LANGUAGES` if it's right-to-left), and add the
code to the `SupportedLanguage` literal in `backend/app/schemas.py`. Keys are
type-checked against `en.json`, so a missing key surfaces at build time.

---

## Appearance

Each member sets their own look under **Settings**, saved to their account and
synced across devices (same mechanism as language):

- **Theme:** Light, Dark, or Auto. Auto follows the device's
  `prefers-color-scheme` and updates live when the OS flips at sunset.
- **Accent:** six palettes (Green, Blue, Violet, Rose, Teal, Terracotta).

How it works: the choice is applied as `data-theme` and `data-accent` attributes
on `<html>`. In `src/index.css`, accent palettes set a small group of `--primary*`
custom properties and dark mode flips the neutral tokens; everything else is
derived. Surface tints use `color-mix(... var(--card))` so a single definition
adapts to both light and dark automatically. The existing `--green*` / `--brick`
variable names are kept as aliases of the new semantic tokens, so the component
styles needed no churn.

**Adding an accent:** add a `[data-accent="<id>"]` block in `index.css` (set
`--primary`, `--primary-strong`, `--accent`), add it to `ACCENTS` in
`src/theme/themes.ts`, and to the `AccentPalette` literal in
`backend/app/schemas.py`. Keep `--primary` dark enough to carry white text.

---

## Local development

Run the two halves separately for hot reload. Vite proxies `/api` to the backend
(see `vite.config.ts`), so the frontend code always calls relative `/api/...`.

**Backend** (any shell; example is bash on Linux/macOS):

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export SECRET_KEY=dev-key DATA_DIR=./data
uvicorn app.main:app --reload --port 8000
```

On Windows PowerShell:

```powershell
cd backend
python -m venv .venv; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:SECRET_KEY="dev-key"; $env:DATA_DIR="./data"
uvicorn app.main:app --reload --port 8000
```

**Frontend** (separate terminal):

```bash
cd frontend
npm install
npm run dev   # http://localhost:5173
```

Interactive API docs are at `http://localhost:8000/docs`.

---

## Data & backups

The SQLite database lives in the `shopping_data` Docker volume at
`/data/shopping.db` (alongside the signing key and first-run credentials).

Because the app runs in WAL mode, a raw file copy can miss the `-wal` sidecar and
produce a torn snapshot. The helper scripts use SQLite's online-backup API, which
is safe while the app is running:

```bash
# Back up -> ./backups/shopping-YYYYMMDD-HHMMSS.db  (Linux/macOS host, bash)
./scripts/backup.sh

# Restore from a backup (stops the app, swaps the file, clears stale WAL, starts)
./scripts/restore.sh ./backups/shopping-20260621-101500.db
```

Schedule `backup.sh` from cron and prune old files with
`find ./backups -name 'shopping-*.db' -mtime +30 -delete`.

On **PostgreSQL**, use the native tools instead:

```bash
docker compose exec -T db pg_dump -U shopping shopping > backup.sql
# restore: cat backup.sql | docker compose exec -T db psql -U shopping shopping
```

---

## Using PostgreSQL (optional)

SQLite is the zero-config default and is the right choice for a household. If you
prefer Postgres, the app speaks it through `DATABASE_URL` — the driver just isn't
in the default image to keep it small. A compose override wires up both:

```bash
# Builds the image with the Postgres driver and starts a bundled db service.
POSTGRES_PASSWORD=$(openssl rand -hex 16) \
  docker compose -f docker-compose.yml -f docker-compose.postgres.yml up -d --build
```

Or point at an existing server: build with the driver
(`docker build --build-arg INSTALL_DB_EXTRAS="psycopg[binary]" .`) and set
`DATABASE_URL=postgresql+psycopg://user:pass@host:5432/dbname`. Keep the `/data`
volume mounted — the signing key and first-run credentials still live there.
Tables are created automatically on first start.

## Updating

```bash
git pull            # or copy in the new files
docker compose up -d --build
```

Your data persists in the volume across rebuilds.

---

## API overview

All `/api/*` routes except login require a `Bearer` token. Routes under
`/api/users` additionally require an admin account.

| Method | Path                                   | Purpose                       |
| ------ | -------------------------------------- | ----------------------------- |
| POST   | `/api/auth/login`                      | Log in, get a token            |
| GET    | `/api/auth/me`                         | Current user (incl. admin flag & language) |
| PATCH  | `/api/auth/me`                         | Update your own prefs (language, accent, theme) |
| POST   | `/api/auth/change-password`            | Change your own password (revokes other sessions) |
| POST   | `/api/auth/logout`                     | Clear the session cookie       |
| GET    | `/api/users`                           | List members _(admin)_         |
| POST   | `/api/users`                           | Add a member _(admin)_         |
| DELETE | `/api/users/{id}`                      | Remove a member _(admin)_      |
| POST   | `/api/users/{id}/reset-password`       | Reset a member's password _(admin)_ |
| GET    | `/api/lists`                           | All shared lists               |
| POST   | `/api/lists`                           | Create a list                  |
| PATCH  | `/api/lists/{id}`                      | Rename a list                  |
| DELETE | `/api/lists/{id}`                      | Delete a list (and its items)  |
| GET    | `/api/lists/{id}/items`                | Items in a list                |
| POST   | `/api/lists/{id}/items`                | Add an item                    |
| PATCH  | `/api/items/{id}`                      | Edit / check / uncheck an item |
| DELETE | `/api/items/{id}`                      | Remove an item                 |
| POST   | `/api/lists/{id}/items/clear-checked`  | Remove all checked items       |

---

## Project layout

```
shopping-list/
├── backend/
│   ├── app/
│   │   ├── main.py          # app, CORS, serves the SPA + API
│   │   ├── config.py        # env-driven settings
│   │   ├── database.py      # engine + session
│   │   ├── models.py        # User, ShoppingList, Item
│   │   ├── schemas.py       # Pydantic I/O
│   │   ├── auth.py          # hashing, JWT, current-user dep
│   │   └── routers/         # auth, users (admin), lists, items
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/           # Login, Lists, ListDetail, Admin, Settings
│   │   ├── i18n/            # setup + locales/*.json (20 languages)
│   │   ├── theme/           # accent palettes + light/dark application
│   │   ├── api/             # typed fetch client
│   │   └── auth/            # auth context (language + appearance sync)
│   ├── public/              # PWA icons + favicon
│   └── vite.config.ts       # build, dev proxy, PWA config
├── Dockerfile               # node build → python runtime
├── docker-compose.yml
└── .env.example
```
