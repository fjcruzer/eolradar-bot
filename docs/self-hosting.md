# Self-hosting

EOL Radar Bot is a Node.js process and container image. It only makes outbound connections: HTTPS to [eolradar.dev](https://eolradar.dev/) and to Slack, plus a WebSocket to Slack when [Socket Mode](#socket-mode) is on.

You need a Slack app and Node.js 22+ (or Docker / Kubernetes). You do not need a public inbound URL if you use Socket Mode.

## Configure the Slack app

Create the app at [https://api.slack.com/apps](https://api.slack.com/apps). The bot needs the `commands` and `chat:write` bot scopes, then **Install to Workspace**.

Two ways to deliver `/eol`:

### HTTP request URL

Use this when the process has a public HTTPS URL.

1. Create the app from [`slack-app-manifest.yml`](../slack-app-manifest.yml). Replace the request URL host with yours. The path is `/slack/commands`, for example `https://eol.example.com/slack/commands`.
2. Copy **Basic Information → Signing Secret** into `SLACK_SIGNING_SECRET`.
3. Copy **OAuth & Permissions → Bot User OAuth Token** (`xoxb-...`) into `SLACK_BOT_TOKEN`.

Slack must be able to reach that URL. The process checks the signature on each command.

### Socket Mode

Use this when the network can open outbound connections but cannot accept an inbound URL.

1. Create the app from [`examples/slack-app-manifest.socket.yml`](../examples/slack-app-manifest.socket.yml). The slash command has no request URL, and `socket_mode_enabled` is true.
2. After the app exists, open **Basic Information → App-Level Tokens**. Generate a token with the `connections:write` scope. A manifest cannot create this token. Put it in `SLACK_APP_TOKEN` (`xapp-...`).
3. Install the app and set `SLACK_BOT_TOKEN` as above. Socket Mode does not use the signing secret.

The process calls `apps.connections.open` and keeps the WebSocket Slack returns. `/eol` arrives on that socket and the reply is sent back on it. The digest still uses `chat.postMessage` with the bot token.

You can leave `SLACK_APP_TOKEN` empty and use HTTP only. If both are set, HTTP and Socket Mode both answer `/eol`.

## Environment

Copy [`.env.example`](../.env.example) to `.env` for a shell or for Docker Compose. Do not commit `.env`. Variables that are already set in the environment win over the file.

| Name | Default | Purpose |
| --- | --- | --- |
| `EOL_API_BASE` | `https://eolradar.dev` | API origin. HTTPS only. |
| `SLACK_SIGNING_SECRET` | empty | Verifies HTTP slash commands. |
| `SLACK_BOT_TOKEN` | empty | `chat.postMessage` for the digest. |
| `SLACK_DIGEST_CHANNEL` | empty | Channel id (`C...`). Empty skips the digest. |
| `DIGEST_SERVICES` | empty | Comma-separated slugs. `all` or empty means every service. |
| `SLACK_APP_TOKEN` | empty | App-level token. Setting it turns Socket Mode on. |
| `PORT` | `8080` | HTTP port. `0` picks a free port. |
| `HOST` | `0.0.0.0` | Bind address. |
| `STORE` | `memory` | `memory`, `file`, or `sqlite`. |
| `STORE_PATH` | `./data/eolradar-bot.json` (`.sqlite` for sqlite) | File used when `STORE` is `file` or `sqlite`. |
| `DIGEST_CRON` | `0 14 * * MON` | UTC cron for the in-process digest. `off` disables it. |
| `DIGEST_CATCHUP_MINUTES` | `15` | Post a missed slot when the process starts within this many minutes of it. `0` disables catch-up. |

`0 14 * * MON` is Monday 14:00 UTC. Day-of-week numbers are POSIX (`1` is Monday, `0` and `7` are Sunday). Names `SUN`–`SAT` are accepted.

Run only one digest scheduler: either the in-process cron (`DIGEST_CRON`) or an external scheduler calling the `digest` subcommand (with `DIGEST_CRON=off` on the server).

The store keeps the short-lived API cache and, when the in-process scheduler is enabled, a record of the last digest slot so a restart in the same minute does not post twice. `memory` is enough for one process and works on a read-only filesystem (and is all you need when using an external scheduler). `file` is a JSON file. `sqlite` uses Node's built-in `node:sqlite` module, which Node 22 still marks experimental (the process logs a warning the first time it opens the database).

`GET /health` and `GET /healthz` return `{"ok":true}` when the process is up. `GET /readyz` performs a read-only store check and, if Socket Mode is configured, verifies the WebSocket has received Slack's hello. It returns 503 before that.

The process can start before the Slack values are set. Commands then fail until you add them, and the digest skips until a channel and bot token are set.

## Running the digest as a portable job

The built server and container image accept a `digest` subcommand that posts the weekly digest once and exits (`0` on success, `1` if `SLACK_BOT_TOKEN` or `SLACK_DIGEST_CHANNEL` is missing or the post fails):

```bash
# Container
docker run --rm --env-file .env ghcr.io/fjcruzer/eolradar-bot:latest digest

# Built Node CLI
node dist/server.js digest
```

When you run `digest` from Kubernetes `CronJob`, systemd timer, or host `cron`, set `DIGEST_CRON=off` on the bot server.

## Script

```bash
npm ci
npm test
npm run build
cp .env.example .env
# edit .env
npm start
```

`npm start` runs `dist/server.js serve`. `npm run dev` runs the TypeScript entry with `tsx` without a build. `npm run digest` runs the one-shot digest with `tsx`.

An example service unit is [`deploy/systemd/eolradar-bot.service`](../deploy/systemd/eolradar-bot.service). It expects Node at `/usr/bin/node`, the built tree at `/opt/eolradar-bot`, secrets in `/etc/eolradar-bot.env`, and a system user `eolradar`. systemd's `StateDirectory` creates `/var/lib/eolradar-bot` for the file store.

```bash
sudo useradd --system --home-dir /opt/eolradar-bot eolradar
sudo install -d -o eolradar -g eolradar /opt/eolradar-bot
sudo cp -a dist package.json /opt/eolradar-bot/
sudo cp .env.example /etc/eolradar-bot.env
sudoedit /etc/eolradar-bot.env
sudo cp deploy/systemd/eolradar-bot.service /etc/systemd/system/eolradar-bot.service
sudo systemctl daemon-reload
sudo systemctl enable --now eolradar-bot
```

To run the digest as a separate systemd timer instead of inside the daemon, set `DIGEST_CRON=off` in `/etc/eolradar-bot.env` and install the timer units:

```bash
sudo cp deploy/systemd/eolradar-bot-digest.service deploy/systemd/eolradar-bot-digest.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now eolradar-bot-digest.timer
```

## Container

The image is published to `ghcr.io/fjcruzer/eolradar-bot` from this repository's GitHub Actions workflow on `main` and on `v*` tags, using `GITHUB_TOKEN` only. Published images are multi-arch (`linux/amd64` and `linux/arm64`) with SLSA provenance and SBOM attestations.

```bash
cp .env.example .env
# edit .env
docker compose up --build
```

Compose stores the file store at `/data/store.json` on a named volume, runs as uid 1000, and drops capabilities. The image healthcheck calls `/healthz`.

Without Compose:

```bash
docker build -t eolradar-bot .
docker run --rm -p 8080:8080 --env-file .env -e DIGEST_CRON=off eolradar-bot
curl -fsS http://127.0.0.1:8080/healthz

# One-shot digest using the same image
docker run --rm --env-file .env eolradar-bot digest
```

The runtime image does not install `node_modules`. The server and CLI are a single bundled file.

## Kubernetes and Helm

Plain manifests are in [`deploy/kubernetes/`](../deploy/kubernetes/). They run one replica by default, as uid 1000, with a read-only root filesystem, dropped capabilities, and liveness (`/healthz`) and readiness (`/readyz`) probes.

```bash
kubectl apply -k deploy/kubernetes
kubectl rollout status deployment/eolradar-bot
```

That does not create a Secret. Copy [`deploy/kubernetes/secret.example.yaml`](../deploy/kubernetes/secret.example.yaml), fill it in somewhere outside the repo, and apply that copy. The Deployment tolerates a missing Secret: the pod starts and serves health checks, and Slack calls fail until the values exist.

[`deploy/kubernetes/ingress.yaml`](../deploy/kubernetes/ingress.yaml) is not part of the kustomization. Apply it only for HTTP mode, after setting the host. Socket Mode does not need an Ingress.

[`deploy/kubernetes/cronjob.yaml`](../deploy/kubernetes/cronjob.yaml) runs the weekly digest as a Kubernetes `CronJob` (`args: ["digest"]`). If you apply it, set `DIGEST_CRON: "off"` in `configmap.yaml` so the Deployment does not also post the digest (and you can then raise `replicas` above 1).

With Helm:

```bash
# Single replica with in-process digest scheduler
helm install eolradar-bot deploy/helm/eolradar-bot \
  --set secret.existingSecret=eolradar-bot

# Stateless multi-replica server + Kubernetes CronJob for the digest (recommended for production)
helm install eolradar-bot deploy/helm/eolradar-bot \
  --set secret.existingSecret=eolradar-bot \
  --set replicaCount=2 \
  --set config.digestCron=off \
  --set digestCronJob.enabled=true
```

The Helm chart rejects `replicaCount > 1` or `digestCronJob.enabled=true` while `config.digestCron` is not `"off"`. When `config.digestCron="off"` and `persistence.enabled=false`, the Deployment automatically switches from `Recreate` to `RollingUpdate`.

To keep a file store with the in-process scheduler:

```bash
helm install eolradar-bot deploy/helm/eolradar-bot \
  --set secret.existingSecret=eolradar-bot \
  --set config.store=file \
  --set config.storePath=/data/store.json \
  --set persistence.enabled=true
```

`persistence.enabled` with `config.store=memory` is rejected. Chart defaults are in [`deploy/helm/eolradar-bot/values.yaml`](../deploy/helm/eolradar-bot/values.yaml).

## What is left

- A Microsoft Teams adapter can call `runCommand` and `buildDigest` and render `BotMessage` itself.
- Redis and Postgres are not implemented. The store interface is `get`, `set`, `delete`, `add`, and `check`.
