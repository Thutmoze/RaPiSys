<div align="center">

# RaPiSys

**A production-grade system dashboard for the Raspberry Pi 5**

Active-cooling & PMIC telemetry · server-side metric history on your NAS · Pi-hole DNS analytics & one-click install · network/sessions/reports/inventory/updates · email & Telegram alerting · hardened container + host-agent architecture

*Based on the excellent [zepgram/pi-dashboard](https://github.com/zepgram/pi-dashboard) (MIT), extended for Pi 5 deployments.*

</div>

---

![RaPiSys overview](docs/screenshots/overview.png)

## Why RaPiSys?

The upstream dashboard is a great live view, but everything it shows lives in your browser and disappears on refresh, and nothing is collected while no tab is open. RaPiSys adds a **server-side brain**: a background sampler records metrics into SQLite every 10 seconds, history can live **on your NAS** to protect your SD card, undervoltage and throttling incidents are logged with timestamps even when nobody is watching, and a **host agent** safely exposes the things a container can't do (fan control, NAS mounting, apt and firmware updates).

The original design language is preserved exactly: same dark glassmorphism, same cyan/purple accents, same themes and display modes. The original dashboard *is* the Overview page, pixel-identical.

## Features

| Area | What you get |
|---|---|
| **Pi 5 hardware** | Fan RPM, duty cycle, auto/manual control · CPU/SoC temperature with historical charts · throttle & undervoltage detection with a persistent event log · PMIC power telemetry (core voltage, 5 V rail, board watts) |
| **History engine** | 10 s sampling into SQLite · tiered downsampling (10 s → 1 m → 10 m → 1 h) · configurable retention (7–3650 days) · DB relocatable to a NAS with automatic network-FS-safe journaling and local fallback |
| **First-run wizard** | Guided setup for NAS mounting (SMB/CIFS incl. SMB1 legacy NAS, NFS), database location, retention policy, SMTP, all from the browser |
| **Alerts & notifications** | Server-side rule engine (anti-flap state machine, severities, cooldowns) · **Container health** rules: watch one container, a picked set, or all containers (new ones included, with an exclude list) and alert when a container stops running, turns unhealthy (Docker `HEALTHCHECK`; *starting* never counts) or keeps restarting (N restarts in M minutes); one alert per container, with the last healthcheck output and exit code in the message; a bell on each Containers card adds or removes that container from a managed *Container health* rule · authenticated SMTP (STARTTLS/465) · **Telegram** push notifications · credentials encrypted at rest (AES-256-GCM) and write-only via API · test-send buttons |
| **Service checks** | Each configured service is probed by `checkType`: `http`, `https`, `tcp`, `redis`, `dns` or `interface`. HTTPS checks accept self-signed certificates, and an `http` check retries over HTTPS when the port only speaks TLS, so a TLS-only service is not shown offline · discovery names a port after the application that owns it (the host agent's `ports.owners` reports each port's process and container; Docker reports published ports), so a Compose app is named after its project and Pi-hole's ports read *Pi-hole DNS* / *Pi-hole Admin* instead of port guesses · the Services editor picks icons and offers each detected name as a one-click *Use* (or *Keep* to dismiss) |
| **Sessions** | Live SSH (via systemd-logind, utmp fallback), RealVNC and Tailscale sessions · login history and durations recorded server-side · disconnect active sessions |
| **Settings page** | Manage NAS mounts (mount/remount/unmount, persisted as systemd units), relocate the metrics database, and review retention, mode, SMTP and agent status, all from the web UI |
| **Network analytics** | Live per-interface throughput (streaming chart; each interface gets its own colour, and clicking its dot picks another, saved per node), built-in bandwidth history per interface (hour / day / month bars, no vnStat daemon; an existing vnStat history is imported once), protocol distribution, top processes (socket activity, or opt-in per-process bandwidth via nethogs), and a rich **DNS Analysis** card (daemon-light, built on /proc and ss) |
| **Pi-hole / DNS** | First-class [Pi-hole](https://pi-hole.net/) integration: **one-click install** (host `curl\|bash` or Docker, with automatic free-port selection), auto-detection & auto-populate of the connection, v6 (FTL REST) **and** v5 (PHP API) support, query/category/record-type analytics, blocking pause/resume, a toggle to route the Pi's own DNS through Pi-hole (with fallback), update detection with one-click upgrade (a Docker Pi-hole is found by its configured `pihole/pihole` image or the name `pihole`, so it is still detected after its tag moved to a newer image; the check is read-only: it compares the running image with the local tag and Docker Hub's digest, never pulls, and reports a pulled-but-not-applied image as an update; the Updates tab shows Pi-hole in its own *Applications* row while it has an update or its last check failed ("Check for updates" checks Pi-hole too), with installed and available versions of the image, Core, Web and FTL, a security tag, advisory count and urgency drawn from the GitHub release notes, a changelog viewer of those notes, an Update button (Check now after a failed check), and each update recorded in Update History), and **scheduled, safe backups of the Pi-hole query DB to your NAS** (consistent `sqlite3 .backup` + gzip + retention; the live DB stays on the Pi) |
| **Case controller** | Optional [Pironman 5 Mini](https://www.sunfounder.com/products/pironman-5-mini) integration: a gated **Case** tab installs the SunFounder software on the host (one-click Full or Slim, or Manual), then controls the case fan (mode, LED) and RGB lighting (enable, style, colour, brightness, speed) and the OLED temperature unit live via the pm_dashboard API, with an agent file-write fallback. Compact summary widget on Overview and a gated card on Hardware. State changes are recorded to the event log. |
| **Reports** | Daily/weekly/monthly summaries (min/avg/max/p95 per metric, peak windows), a 0–100 weighted system health score with per-factor breakdown, metric trend sparklines, and CSV/JSON/print-to-PDF export, materialized nightly to the database |
| **Inventory** | Searchable, paginated catalog of installed apt packages (version, size, install date), systemd services (status, description), and Docker containers (image, state), synced to the database every 30 min, queried server-side so 1,500+ packages never flood the browser |
| **Updates** | apt update detection with security/kernel tagging, per-package or security-only upgrades, full dist-upgrade behind a typed confirmation, a pre-upgrade plan that lists every dependency apt will pull in (each expands in place to its description, what requires it, and its new changelog entries), rpi-eeprom firmware updates, package changelogs (for vendor packages that ship none, the vendor's published release notes are fetched and shown in the same view, up to the version apt offers: built-in sources for `claude-desktop`, `tailscale`, `gh` and Docker (engine notes from docs.docker.com with their CVEs, containerd and the buildx/compose/model plugins from GitHub releases, replacing the stub changelogs Docker's packages ship), and for any other package with no changelog whose apt Homepage is a GitHub repository, that repository's releases feed), and update history; an **About** button (purple **i**) beside each package explains what it is from apt's own data: the full description, why it is installed (by you, as a dependency of what, or essential/protected), which installed packages need it, source/section/archive/size, and links to the homepage and Debian pages; upgrades stream live to the UI over SSE, executed through the host agent. **Reboot-required detection**: packages that need a reboot are tagged before install, and afterwards the page (plus a dot on the Updates nav item) says exactly what is waiting: a newer kernel than the running one, GPU firmware or a staged bootloader, `/run/reboot-required`, or host programs still running libraries an upgrade replaced. One-click reboot, always behind a confirmation; available as the alert metric **Reboot required to finish updates** (`updates.reboot_required`, e.g. `>= 1`, sustain 60 s, escalate after 604800 s for a weekly reminder) |
| **Two operating modes** | **Monitor only**: read-only like upstream, Pi-control features disabled outright · **Full control**: fan/NAS/updates/reboot from the UI, gated behind a **local admin account with optional TOTP MFA** (recommended, on by default) (Google Authenticator, Authy, 1Password, fully offline, no cloud) |
| **Multi-node** | Add a second (or Nth) Pi and switch between them in place from one dashboard. Each node runs the full stack and writes only to its own database, so there is no shared-DB constraint, no replication and no failover script: if one node dies you open another node's URL, and it is already running with its own complete history. Peers are polled read-only over HTTPS (self-signed accepted, certificate pinned on first use), added by LAN IP, mDNS name, Tailscale name or a **network scan** of the local subnet, and a `peer unreachable` alert rule means the surviving node is what tells you the other one went down |
| **Host agent** | Tiny root systemd service with a *fixed allowlist* of operations, HMAC-authenticated over a Unix socket, lets the web container run **non-root with all capabilities dropped** |
| **DevOps** | One-command install · snapshot-based upgrades with automatic rollback · deep health checks |
| **Self-contained** | No CDN dependencies at runtime, works on offline/air-gapped LANs |

> **Status:** all feature areas above are implemented and shipping. The dashboard is in active use on a Pi 5 running Raspberry Pi OS Trixie.

## Screenshots

| Overview | Hardware |
|---|---|
| ![Overview](docs/screenshots/overview.png) | ![Hardware](docs/screenshots/hardware.png) |

| Network & DNS analytics | Settings: DNS / Pi-hole |
|---|---|
| ![Network](docs/screenshots/network.png) | ![DNS settings](docs/screenshots/settings-dns.png) |

| First-run wizard | Operating mode & MFA enrolment |
|---|---|
| ![Wizard](docs/screenshots/wizard.png) | ![Mode & MFA](docs/screenshots/wizard-mfa.png) |

| Settings: Case (install) | Settings: Case (installed, live controls) |
|---|---|
| ![Case settings](docs/img/case-1.png) | ![Case live controls](docs/img/case-2.png) |

| Overview widget & Hardware card |
|---|
| ![Case widget and Hardware card](docs/img/case-3.png) |

> Captured from the actual app via the Playwright helpers in `docs/` (run `node docs/capture-screenshots.cjs http://<your-pi>:3001`). Demo fixture data is used on the Hardware page when the build machine has no Pi 5 cooler.

---

## Installation

### Requirements

- Raspberry Pi 5 (any RAM size); Pi 4 works with hardware features gracefully hidden
- Raspberry Pi OS **Bookworm** or **Trixie** (64-bit)
- **Docker + Docker Compose v2** ([install guide](https://docs.docker.com/engine/install/debian/))
- Node.js on the host (for the agent; the installer adds it if missing)

### Quick install (recommended)

```bash
# 1. Get the source onto your Pi
git clone https://github.com/Thutmoze/RaPiSys.git
cd RaPiSys

# 2. One command does everything
sudo ./deploy.sh install
```

The installer:

1. Verifies the platform (Pi 5, Bookworm/Trixie, Docker)
2. Installs host packages: `cifs-utils`, `nfs-common`
3. Generates secrets into `.env` (`ADMIN_TOKEN`, `SECRET_KEY` for credential encryption, `AGENT_SECRET`) and restricts CORS to your LAN address
4. Installs and starts the **rapisys-agent** systemd service
5. Builds the container image from source and starts it (non-root, `cap_drop: ALL`)
6. Waits for `/api/health` and `/api/health/deep` to go green

Then open **`http://<your-pi>:3001`**. The **setup wizard** appears on first visit:

1. **Welcome**: environment check (agent reachable, encryption key present)
2. **Mode**: choose what this dashboard may do:
   - **Monitor only**: read-only, exactly like the original Pi-Dashboard. No account needed; Pi-control endpoints are disabled server-side.
   - **Full control**: enables fan control, NAS management, updates and reboot. You register a **local administrator** (username + password) and (recommended, on by default but your choice) enrol **two-factor authentication** by scanning a QR code with any TOTP app. Verification happens on the spot, and the wizard browser is signed in automatically.
3. **Storage**: optionally mount your NAS (WD My Cloud EX2 Ultra → SMB 3.0; WD My Book World Edition II → SMB 1.0, with a security warning). Keep the database on the Pi's local storage and let the NAS hold **compressed backups** of it (Settings → Storage → *Back up database to NAS*). Running the database directly from a share is possible but not recommended: SQLite reads are synchronous, and a slow share freezes the whole dashboard. Choosing another directory (wizard → Advanced, or Settings → Storage → Edit) checks it first: a network share must be confirmed explicitly, and if the folder already holds a database you choose between copying the current one over (the old file is kept as `rapisys.db.replaced-<date>`) and switching to that file's history. Swapping the NAS share never moves a local database onto it.
4. **Retention**: 7 / 30 / 90 / 180 / 365 days or custom. The same period prunes events, closed login sessions, resolved alert incidents and Update History.
5. **Email**: SMTP for alerts, with a *Send test email* button
6. **Done**: history is already recording in the background

**How auth works day-to-day (full-control mode):** every browser starts read-only. The first time you touch an admin action (change the fan, edit a rule, save settings) a sign-in dialog asks for username, password and the 6-digit code from your authenticator; the session then persists in that browser for 30 days (revocable by signing out via the lock icon in the navigation rail). The `ADMIN_TOKEN` printed at install remains valid as an `X-Admin-Token` header for scripts and automation only.

### Manual build (without deploy.sh)

```bash
git clone https://github.com/Thutmoze/RaPiSys.git
cd RaPiSys
cp .env.example .env
# fill in ADMIN_TOKEN, SECRET_KEY, AGENT_SECRET (openssl rand -hex 32)
docker compose up -d --build
```

Without the host agent you still get the full dashboard, history, wizard and alerts; fan *control*, NAS mounting from the UI, and update execution will show a hint asking you to run `deploy.sh` (they require host privileges by design).

### Day-2 operations

```bash
sudo ./deploy.sh status      # app + agent + deep health
sudo ./deploy.sh upgrade     # pull → snapshot → agent sync → rebuild → health-gate → auto-rollback on failure
sudo ./deploy.sh rollback    # restore the newest snapshot (image, database, config and agent)
sudo ./deploy.sh uninstall   # remove (add --purge to delete data)
```

`upgrade` is the one command to deploy a new version. It pulls as the checkout's owner, reinstalls and restarts the host agent only when `agent/` changed (after a syntax check), and rolls the agent back with everything else if the new version fails its health gate. A plain `docker compose up -d --build` updates the container only, which can leave a new dashboard talking to an old agent ("operation not allowed"). If that happens, or the agent stops answering, a banner at the top of every page says so for the node you are viewing, with the command that fixes it (`/api/health/agent` compares the hash of the code the agent is running with the agent shipped in the dashboard image).

### Database backups and restore

Settings → Storage → **Back up database to NAS** schedules daily or weekly backups (default: daily, keep 14). Each run takes a SQLite online backup of `rapisys.db` on local disk, checks it with `PRAGMA quick_check`, then streams it gzip-compressed to `<nas>/rapisys-backups/rapisys-YYYY-MM-DD-HHMM.db.gz` and prunes the oldest. *Backup Now* runs one immediately with a live log. Every run is logged as a `rapisys.backup.ok` / `rapisys.backup.failed` event, and the alert metric **Database backup to NAS failed** (`storage.backup_failed`, `>= 1`) notifies you when scheduled backups stop working. Backups refuse to run while the database itself is on a network share.

Restore:

```bash
cd ~/RaPiSys && sudo docker compose stop rapisys
gunzip -c /mnt/rapisys/<label>/rapisys-backups/<file>.db.gz | sudo tee data/rapisys.db >/dev/null
sudo rm -f data/rapisys.db-wal data/rapisys.db-shm
sudo docker compose start rapisys
```

### Adding a second node

Each Pi runs its own full RaPiSys install, so there is no "join a cluster" step. On the **new** Pi, run the quick install above, then:

1. **Enable TLS** on it: Settings → Remote Access → HTTPS/TLS. This is required, though a self-signed certificate is fine. Peers are polled every 60 s with an API key attached, and HTTPS is what keeps that key off the wire. A node answering only on `:3001` is found by the scan but cannot be added.
2. **Generate an API key** on it: the API panel in the header (or Settings), which is what the polling node authenticates with.
3. On your **existing** Pi, go to Settings → **Nodes** and either press **Scan network** (sweeps the local subnet and offers whatever it finds, preferring the `.local` name over a raw IP, since a raw IP breaks when the DHCP lease moves) or type the address directly: a LAN IP, an mDNS name, a Tailscale name, or a full URL all work — the port is found by probing.
4. **Add an alert rule** so you are told when a node disappears: Alerts → new rule → metric **Node `<name>` reachable** (in the *Nodes* group), condition `< 1`, sustain 300 s, channel Telegram or email.

The node switcher then appears in the header and on every page title. Selecting a peer (click it, or **Alt+1..9**) switches the whole dashboard to that node in place: same page, same URL, no new tab. Up to four nodes show as a segmented switch; more collapse into one pill with a filterable list. While a peer is shown, the accent turns purple, a strip names the node and the relay latency, and confirm dialogs say which machine an action runs on.

How it works: the browser only ever talks to the node you opened. That node relays each `/api` call to the peer over HTTPS with the stored API key, checking the pinned certificate fingerprint *before* anything (key or body) is sent. The peer accepts the key for **reads** automatically. **Changes** (updates, reboot, settings) need two things: you are signed in on the node you opened, and the peer has **Settings → Nodes → Allow control from other nodes** switched on. That switch can only be flipped on the peer itself, and every relayed change is logged in the peer's events (`peer.control`). Sessions, setup, federation settings and the API key can never be changed through a relay, and in-browser SSH/VNC only reach the node serving the page.

Failover is unchanged: every node runs with its own complete history, so if the node you usually open is down, open another node's URL directly.

### Recommended SMTP providers (free tiers, verified June 2026)

| Provider | Free tier | Notes |
|---|---|---|
| **Brevo** | 300 emails/day | Recommended: SMTP key as password, no domain required |
| **SMTP2GO** | 1,000/month | Recommended alternative, great deliverability |
| **Gmail** | ~500/day | Requires 2FA + an *App Password* |
| Outlook / Microsoft 365 | n/a | **Not supported**: Microsoft retired password-based SMTP in April 2026 (OAuth-only) |

Unauthenticated relays are not supported by design.

---

## Architecture

```
 Browser (vanilla JS, hash-routed pages — no framework)
   Overview │ Hardware │ …            1 s live poll + on-demand history
        ▼
 ┌────────────────────────────────────────────────────────────┐
 │ rapisys container — non-root, cap_drop: ALL (+NET_ADMIN)   │
 │  Express routes → services → repositories → SQLite         │
 │  collectors (read /host/proc, /host/sys)                   │
 │  scheduler: 10 s metrics · hourly retention/downsampling   │
 │  peer-poller: 60 s ─────────────────────────────┐          │
 └──────────────┬─────────────────────────────────┼──────────┘
                │                                 │ GET /api/v1/node-summary
                │                                 │ HTTPS + X-API-Key (read-only)
                │                                 ▼
                │                    ┌────────────────────────┐
                │                    │ other RaPiSys nodes    │
                │                    │ (identical stack, own  │
                │                    │  DB, own alert rules)  │
                │                    └────────────────────────┘
                │ /run/rapisys/agent.sock — HMAC-signed RPC
 ┌──────────────▼─────────────────────────────────────────────┐
 │ rapisys-agent — host systemd unit (root)                   │
 │  FIXED ALLOWLIST: vc.read · fan.* · nas.mount/unmount ·    │
 │  apt.* · eeprom.* · pihole.detect/install/update/backup · │
 │  sys.rebootStatus · sys.reboot(confirm) — nothing else,    │
 │  execFile only,                                            │
 │  strict param validation, journald audit log               │
 └────────────────────────────────────────────────────────────┘
```

Key decisions:

- **SQLite, not a TSDB.** At ~25 metrics × 10 s cadence, SQLite with tiered downsampling stays in the hundreds of MB over 90 days and costs no extra daemon RAM. The storage layer prefers `better-sqlite3` and transparently falls back to Node's built-in `node:sqlite`, so a failed native build can never brick the app.
- **DB on local storage, backups on the NAS.** A database on a CIFS share works, but every synchronous read can block the event loop for as long as the share takes (minutes on an SMB1 box with a large metrics table), so the recommended setup keeps `rapisys.db` local and snapshots it to the NAS. If it is on a share anyway: WAL mode requires shared memory that CIFS/NFS can't provide; RaPiSys detects the filesystem of the DB directory and selects the journal mode accordingly, and survives an offline NAS by falling back to local storage with a visible degraded flag (`/api/health/deep`).
- **Federated nodes, not a primary/secondary pair.** A dormant standby cannot report the primary's death — the thing that would alert you is the thing that failed. Instead every node is identical and independent: cross-node traffic is HTTPS between the *unprivileged* Express servers (read-only unless the target node opts in to control from peers), never between agents, so the root agent stays on its local Unix socket and is unreachable from the network. Nothing is added to `metrics`, `events` or `session_log`; a database only ever holds its own node's data.
- **Privilege split.** Everything root-y lives in the ~500-line, zero-dependency agent with a closed operation set. The web container itself can't run `apt`, write to sysfs, or mount anything, even if compromised.

### Repository layout

```
agent/                  host agent + systemd unit
server/
  core/                 db (engine/journal/migrations), scheduler, crypto, agent client
  collectors/           pure read→object functions (hardware, …)
  repositories/         all SQL (metrics, events, secrets)
  services/             sampler, retention, mailer
  routes/               /api/history, /api/health/deep, /api/setup, /api/hardware
  index.js              legacy server (byte-compatible) + composition hook
  rapisys.js            composition root for the new subsystems
src/
  main.js               legacy dashboard (Overview) — minimally touched
  modules/app.js        router, nav rail, wizard, Hardware page
deploy.sh               install / upgrade / rollback / status / uninstall
```

### API additions

All legacy endpoints (`/api/stats`, `/api/settings`, `/api/v1/system`, …) are byte-compatible. New:

| Endpoint | Description |
|---|---|
| `GET /api/history?metric=temp.cpu&range=24h` | stored series, auto-resolution |
| `GET /api/history/metrics` · `/api/history/events` | available series, event log |
| `GET /api/health/deep` | db/agent/scheduler/disk health (deploy gate), plus event-loop delay (mean/p50/p99/max over 5 min windows, informational) |
| `GET /api/hardware` · `POST /api/hardware/fan` | Pi 5 snapshot, fan control 🔒 |
| `/api/setup/*` | wizard: status, mode, NAS mount, storage, retention, SMTP, complete |
| `/api/auth/*` | register + MFA enrolment (wizard-only), login, logout, whoami |
| `/api/storage/backup` | database backups to the NAS: `GET` status/schedule/files, `POST /config` `{enabled, frequency, retain}`, `GET /run/stream` (SSE, run now) |
| `/api/alerts/*` · `/api/sessions/*` | alert rules/active/history; `GET /api/alerts/containers` (live containers, health, which rules watch them) and `POST /api/alerts/containers/:slug/watch` `{watch}` (Containers card bell) · live sessions + login history |
| `/api/network` · `/api/network/iface-colors` · `/api/network/dns/*` | network snapshot · interface colours (GET, PUT 🔒 `{iface, color \| null}`) · Pi-hole config/test/detect/install/blocking/update/`release-notes`/system-resolver/backup 🔒 |
| `/api/reports/*` · `/api/inventory/*` · `/api/updates/*` | report aggregation/export · package/service/container inventory · update detection & execution, `about/:pkg` (package facts), `run/:id` (state and missed output of an upgrade whose stream dropped, e.g. when upgrading Docker restarts RaPiSys; one upgrade runs at a time), `reboot-status` and `reboot` 🔒 |
| `/api/disk/*` · `/api/inventory/recommendations*` | Disk cleanup: `GET usage`, `scan`, `scan/last` (last saved scan, shown instantly), `scan/stream` (SSE: `step`, `category`, `done`; saved), `clean/stream` (SSE) 🔒, `schedule` · Recommended to Remove: snapshot (`?cachedOnly=1` answers `{none:true}` before the first analysis), `recommendations/stream` (SSE: `check` per source, then `done`; saved) |
| `/api/layouts/*` | dashboards registry, per-dashboard layouts, reorder 🔒 |
| `/api/pironman/*` | Case controller: status/detect/config/settings, install & update over SSE, restart 🔒 |
| `/api/nodes/*` · `GET /api/v1/node-summary` | peer CRUD, connection test, LAN scan 🔒 · compact snapshot read by peers (API-key gated) |
| `ALL /api/nodes/:id/proxy/*` · `PUT /api/nodes/peer-control` | relay any `/api` call to a peer for the unified view (writes 🔒 here and gated by the peer's own switch) · allow/deny control from other nodes 🔒 |

🔒 = requires `X-Admin-Token`.

## Development

```bash
npm install
npm run dev        # API on :3001 + Vite on :5173
npm test           # vitest unit suite
npm run build      # production bundle to dist/

# Hardware page on a non-Pi machine:
RAPISYS_DEMO=1 node server/index.js
```

## Security notes

- **Full-control mode** gates Pi-control behind a local admin with optional (default-on) TOTP MFA: passwords are scrypt-hashed, the TOTP secret is AES-256-GCM encrypted at rest, browser sessions are random 256-bit values stored only as SHA-256 hashes (30-day sliding expiry), and logins are rate-limited (10 attempts / 15 min / IP) with every attempt audit-logged.
- In full-control mode, the **Sessions** page (who is logged in, source IPs, Tailscale devices) requires the admin session; unauthenticated browsers get the sign-in dialog.
- In full-control mode every data endpoint needs the admin session, including the legacy ones (`/api/stats`, `/api/sysinfo`, `/api/services`, `/api/settings`): a signed-out browser gets the sign-in dialog and no host data (process command lines included). `/api/health` stays open for health checks, and `/api/setup/status` tells a signed-out browser only whether setup is done.
- Browser requests from another site, or another app on the same Pi (a different port), are refused on `/api` (`Sec-Fetch-Site`), so a link elsewhere cannot start an upgrade or package change in a signed-in admin's browser. Scripts and peers (no such header) are unaffected; origins listed in `CORS_ORIGINS` stay allowed.
- **Monitor-only mode** disables Pi-control endpoints entirely, setup changes after the wizard included (NAS, database location, mode, SMTP, Telegram); there is nothing to log into and nothing a LAN guest can change on the Pi.
- Registration and MFA enrolment are only possible during first-run setup; afterwards those endpoints return 403 forever (reset via a clean reinstall). Within setup, once an admin account is active only that admin's signed-in browser can replace it.
- Every response carries a Content Security Policy that runs only the dashboard's own scripts (an injected `<script>` or inline handler does not execute), keeps connections on the same host and forbids framing, plus `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`. Browsers report any blocked resource to `/api/csp-report`; it appears in the event log as `csp.violation`.
- The SSH terminal and VNC WebSockets only accept the dashboard's own origin (or one listed in `CORS_ORIGINS`), so another web app on the same Pi cannot open them with the admin's cookie.
- Each authenticator code is accepted once; a password change signs out every other session (the browser that made the change stays signed in).
- The browser terminal never logs in as root: the agent refuses to install its SSH key for `root` or any uid-0 account.
- `ADMIN_TOKEN` (deploy.sh generates one) is for API automation.
- SMTP/NAS credentials are AES-256-GCM-encrypted with `SECRET_KEY`; the API never returns them.
- NAS credentials additionally live only in root-only files on the host (`/etc/rapisys/creds/*.cred`, 0600).
- SMB1 (needed by the WD My Book World Edition II) is insecure by nature; the wizard warns and we recommend isolating such devices on a trusted VLAN.
- **Pi-hole DB backups** never run the live SQLite database off the NAS (SQLite over CIFS/NFS risks corruption and can stop FTL from starting). The live DB stays on the Pi; RaPiSys archives a consistent, gzipped `sqlite3 .backup` snapshot to the NAS on a schedule, pruned to a retention count.
- The agent socket is `0660 root:rapisys`; every operation is HMAC-verified with a 30 s replay window and audit-logged to journald, with credentials in its parameters (passwords, auth keys, tokens) redacted.
- `deploy.sh` upgrade snapshots (`/var/lib/rapisys/snapshots`, which hold `.env` and the database) are root-only.
- **No Docker socket in the container.** `/var/run/docker.sock` is full control of Docker (mounting it `:ro` does not stop API writes), which is root on the host. Instead the agent serves `/run/rapisys/docker-ro.sock` (`0660 root:rapisys`), which forwards only `GET /containers/json` and `GET /containers/<id>/json`, with each container's environment stripped from inspect data. Everything else gets a 403 and a journald entry. Removing a container from Inventory goes through the allowlisted `docker.removeContainer` agent op.
- **Case controller (Pironman):** the optional SunFounder pm_dashboard listens on port 34001 without authentication. RaPiSys talks to it on localhost; the Case tab warns you to keep that port firewalled or bound to localhost on a shared LAN, and the SunFounder software runs as its own GPL process, isolated from RaPiSys.

## License & credits

MIT, see [LICENSE](LICENSE). RaPiSys builds on [zepgram/pi-dashboard](https://github.com/zepgram/pi-dashboard); huge thanks to its author for the foundation and the visual design this project deliberately preserves.
