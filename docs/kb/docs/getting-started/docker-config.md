---
title: Docker Configuration
description: Environment variables, volumes, ports, reverse proxy examples, and update instructions.
---

# Docker Configuration

Environment variables, volumes, ports, reverse proxies, and updates.

---

## Environment variables

### Required

| Variable            | Description                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`    | Signs your session cookies and also wraps your encryption key. Minimum 32 characters. Generate with `openssl rand -base64 48`. Never change it after setup, because [password recovery](../reference/password-recovery.md) needs the original value. |
| `POSTGRES_PASSWORD` | Password for the PostgreSQL container. Generate with `openssl rand -base64 24`. Skip this if you're using `DATABASE_URL`. |

### Optional

| Variable         | Default              | Description                                                                                                                                                     |
| ---------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`  | `postgres`           | PostgreSQL username. Match this in both the app and db services.                                                                                                |
| `POSTGRES_DB`    | `tracker_tracker`    | Database name.                                                                                                                                                  |
| `POSTGRES_HOST`  | `tracker-tracker-db` | PostgreSQL hostname. Change only if using an external Postgres instance without `DATABASE_URL`.                                                                 |
| `POSTGRES_PORT`  | `5432`               | PostgreSQL port. If you change it, uncomment the matching lines in `docker-compose.yml`.                                                                        |
| `DATABASE_URL`   | _(auto-built)_       | Full connection string. Use this instead of `POSTGRES_*` variables when pointing to an external Postgres. Format: `postgresql://user:password@host:5432/dbname` |
| `PORT`           | `3000`               | Container port. The host mapping in `docker-compose.yml` follows this.                                                                                          |
| `BASE_URL`       | _(empty)_            | Your public app URL (such as `https://trackertracker.example.com`). Used for backup metadata and notification links.                                               |
| `SECURE_COOKIES` | _(auto)_             | Set to `true` to mark session cookies as `Secure`. Auto-enabled when `BASE_URL` is HTTPS. Only set this if you serve HTTPS without `BASE_URL`.                  |
| `TZ`             | `UTC`                | Timezone for scheduled tasks and log timestamps (such as `America/Chicago` or `Europe/London`).                                                                      |
| `LOG_LEVEL`      | `info`               | Log verbosity. Options: `error`, `warn`, `info`, `debug`.                                                                                                       |
| `LOG_FILE`       | _(none)_             | Write logs to disk at this container path (such as `/data/logs/tracker-tracker.log`).                                                                              |
| `DISABLE_LOGIN_LOCKOUT` | _(unset)_     | Set `true` to stop failed-attempt lockouts being enforced, for when you have locked yourself out, because the in-app toggle sits behind the login you cannot reach. Also suppresses enforcement on the backup-restore password check. Failed attempts are still counted, and a successful login clears them. Unset it once you are back in. See [HTTP 429](../troubleshooting.md#http-429-too-many-failed-login-attempts). |
| `DISABLE_OUTBOUND_REQUESTS` | _(unset)_ | Set `true` to stop the instance and your browser contacting anything outside it: no tracker polls or logins, no download-client heartbeats, no Prowlarr sync, no Discord or webhook notifications, no avatar or image-host fetches, no TrackerHub status and no update check. Poll Now, the test buttons, image upload and the live torrent lists answer HTTP 503 instead, and cached avatars are still served. Scheduled backups still run, since they only write to disk. Meant for a release rehearsal or for debugging, so a local copy restored from your production backup never reuses your real tracker keys and cookies from a second IP. Restore and login still work, and the switch holds through both. It fails closed: only `false`, `0`, `no` or an empty value leave requests on, so a typo turns them off and logs an error at boot. Unset it and restart to resume polling. |

### Reverse-proxy sign-in

If you already sign in to your apps through an authenticating reverse proxy (Authentik, Authelia, oauth2-proxy and similar), Tracker Tracker can accept that sign-in and skip its own login form. It is off unless you set the first two variables.

| Variable                 | Default                | Description                                                                                                                                                  |
| ------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PROXY_AUTH_SECRET`      | _(unset)_              | Turns the feature on. Minimum 32 characters, generate with `openssl rand -base64 48`. Your proxy must send it on every request as `X-Proxy-Auth-Secret`.       |
| `PROXY_AUTH_USERS`       | _(unset)_              | Comma-separated usernames the proxy is allowed to sign in. Required. Matched exactly, capitals included.                                                            |
| `PROXY_AUTH_USER_HEADER` | `X-authentik-username` | Header in which your proxy reports the signed-in user (Authelia and oauth2-proxy use `Remote-User` / `X-Forwarded-User`).                                    |
| `PROXY_AUTH_LOGOUT_URL`  | _(unset)_              | Where **Log Out** sends the browser so the proxy session ends too (Authentik: `/outpost.goauthentik.io/sign_out`). Unset, Log Out returns to the login form. |

How it works, and what to know before turning it on:

- **The secret is the trust anchor, and the proxy must own both headers.** A request is believed only when it carries the secret AND an allowed username. Configure the proxy to set the secret header and the username header itself on every request it forwards, each replacing any copy a client sends: a proxy that adds the secret but passes a client-supplied username through lets any visitor it admits name an allowed user. Do not publish the app's port past the proxy: anyone who can reach the app directly still cannot sign in without the secret, but there is no reason to let them try.
- **The allow list is checked at sign-in only, and the login lockout does not apply to this path.** Removing a user at the proxy does not end a session that user already holds; it ends at Log Out or when the session times out. A proxy sign-in is not a password attempt, so it neither counts toward the lockout nor is stopped by one.
- **Your master password is still needed once.** Stored secrets are encrypted with a key derived from the master password. A proxy sign-in cannot derive that key, so it unwraps the copy the app already keeps for its scheduler (wrapped with `SESSION_SECRET`, the same copy a restart uses). After a first boot, a password change, a lockdown, a restore or a rotated `SESSION_SECRET` there is no copy, and the login form asks for the password one time.
- **Two-factor codes are not asked for on a proxy sign-in.** Your identity provider is the second factor on that path. The password form still enforces TOTP.
- **What changes for security:** whoever can pass your proxy as an allowed user opens the app without the master password. The encryption at rest is unchanged, since the wrapped key and `SESSION_SECRET` were already enough for the scheduler to run unattended.

Traefik with Authentik forward auth, as an example:

```yaml
http:
  middlewares:
    tt-proxy-secret:
      headers:
        customRequestHeaders:
          X-Proxy-Auth-Secret: "the value of PROXY_AUTH_SECRET"
  routers:
    tracker-tracker:
      rule: Host(`trackers.example.com`)
      middlewares: [authentik, tt-proxy-secret]
      service: tracker-tracker
```

Keep `/api/health` reachable for your monitors by whatever route they use today; it needs no sign-in.

!!! info "Settings vs environment variables"
    Day-to-day options (polling interval, privacy mode, proxy config, backup schedule, lockout policy) live in the app under **Settings**. Environment variables control infrastructure: database, ports, logging.

---

## Volume mounts

| Host path                    | Container path                    | Purpose                                                           |
| ---------------------------- | --------------------------------- | ----------------------------------------------------------------- |
| `./data`                     | `/data`                           | App data (`backups/` and `logs/`).                                |
| `./data/backups`             | `/data/backups`                   | Scheduled backups.                                                |
| `./data/logs`                | `/data/logs`                      | Logs when you set `LOG_FILE`.                                     |
| `pgdata` (named volume)      | `/var/lib/postgresql/data`        | PostgreSQL data. Docker manages it, so don't use a network drive. |
| `./postgres/postgresql.conf` | `/etc/postgresql/postgresql.conf` | Custom PostgreSQL config. Required for the bundled database.      |

!!! warning "Back up pgdata"
    This volume holds your entire database. Use the built-in backup (Settings → Backups) for app snapshots. For database-level backups, snapshot the Docker volume or run `pg_dump` separately.

---

## Port configuration

By default the app binds to port `3000`:

```yaml
ports:
  - "${PORT:-3000}:3000"
```

Use a different port? Set it in `.env`:

```ini title=".env"
PORT=8080
```

!!! tip "Running behind a reverse proxy"
    With Nginx, Caddy, or Traefik? Skip the `ports:` block and let your proxy reach the container via Docker's network.

---

## Reverse proxy examples

=== "Nginx"

    ```nginx title="/etc/nginx/sites-available/tracker-tracker"
    server {
        listen 80;
        server_name trackertracker.example.com;
        return 301 https://$host$request_uri;
    }

    server {
        listen 443 ssl http2;
        server_name trackertracker.example.com;

        ssl_certificate     /etc/letsencrypt/live/trackertracker.example.com/fullchain.pem;
        ssl_certificate_key /etc/letsencrypt/live/trackertracker.example.com/privkey.pem;

        # Required for live polling status updates
        proxy_buffering off;
        proxy_cache off;

        # Lets a 400 MB backup and the rest of its form through for restore
        # (nginx allows 1 MB by default)
        client_max_body_size 401m;

        location / {
            proxy_pass         http://127.0.0.1:3000;
            proxy_http_version 1.1;
            proxy_set_header   Upgrade $http_upgrade;
            proxy_set_header   Connection "upgrade";
            proxy_set_header   Host $host;
            proxy_set_header   X-Real-IP $remote_addr;
            proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header   X-Forwarded-Proto $scheme;
        }
    }
    ```

=== "Caddy"

    ```
    trackertracker.example.com {
        reverse_proxy 127.0.0.1:3000
    }
    ```

=== "Traefik"

    Add labels to the app service in `docker-compose.yml`:

    ```yaml title="docker-compose.yml (app service labels)"
    services:
      tracker-tracker-app:
        image: ghcr.io/jordanlambrecht/tracker-tracker:latest
        restart: unless-stopped
        container_name: tracker-tracker-app
        labels:
          - "traefik.enable=true"
          - "traefik.http.routers.tracker-tracker.rule=Host(`trackertracker.example.com`)"
          - "traefik.http.routers.tracker-tracker.entrypoints=websecure"
          - "traefik.http.routers.tracker-tracker.tls.certresolver=letsencrypt"
          - "traefik.http.services.tracker-tracker.loadbalancer.server.port=3000"
        # Remove the ports: block when using Traefik
        networks:
          - traefik_proxy
          - default
    ```

    Assumes Traefik is already running with a `websecure` entrypoint and `letsencrypt` resolver.

!!! info "Set BASE_URL with a reverse proxy"
    Add `BASE_URL=https://trackertracker.example.com` in `.env`. This turns on secure cookies and makes backups and notifications use your public URL.

---

## Health check

A built-in health check comes with the container:

```dockerfile
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1
```

The `/api/health` endpoint returns `200 OK` when both the app and database are healthy. Docker Compose waits for Postgres before starting the app.

---

## Updates

```bash
docker compose pull && docker compose up -d
```

The database schema updates automatically.

!!! tip "Read the changelog first"
    Check the [CHANGELOG](https://github.com/jordanlambrecht/tracker-tracker/blob/main/CHANGELOG.md) before upgrading, especially major versions, which may break backups or environment variables.

To stay on one version, edit `docker-compose.yml`:

```bash
# Change:
image: ghcr.io/jordanlambrecht/tracker-tracker:latest
# To:
image: ghcr.io/jordanlambrecht/tracker-tracker:2.15.1
```

Then run `docker compose pull && docker compose up -d`.
