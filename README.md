# EOL Radar Bot

A Slack bot for [EOL Radar](https://eolradar.dev/) end-of-support dates. Ask `/eol` about a cloud service, or run a weekly Monday digest of versions ending in the next 90 days.

It runs as a portable Node.js process or container—via Docker Compose, Kubernetes/Helm, systemd, or directly with Node.js 22+. Outbound HTTPS only (plus an outbound WebSocket when using Slack Socket Mode, so no public inbound URL is required).

The only data source is the public JSON API at [https://eolradar.dev/api/v1/](https://eolradar.dev/api/v1/). There is no API key. Each document has `schema_version` `"1"` and `generated_at`, and the API asks clients to cache responses for `max-age=300`.

Dates are a planning aid. Confirm them with the provider before you upgrade or set a budget. EOL Radar says so too: the official provider page is the authority.

![Placeholder for a Slack screenshot of /eol eks. Replace docs/screenshot.png after you install the app.](docs/screenshot.png)

The image above is a placeholder. After you install the app, replace `docs/screenshot.png` with a capture of `/eol eks`.

## What you can ask

| Command | Result |
| --- | --- |
| `/eol` | Every service, with the slug to use next time |
| `/eol eks` | Versions, standard and extended support end dates, status, and a link to the service page |
| `/eol rds-postgres` | Fuzzy match. This resolves to Amazon RDS for PostgreSQL (`rds-postgresql`) |
| `/eol upcoming` | Standard or extended support ending within 90 days |
| `/eol upcoming 30` | Same list for 30 days. `180` is the other window |

Names are matched loosely: case, hyphens, and `postgres` versus `postgresql` all work. If several services fit, the bot asks you to pick a slug.

Statuses are the ones EOL Radar publishes: standard support, extended support, ended, or unknown (the provider has not published a date). A month with no day, such as `2026-11`, means the last day of that month.

## Weekly digest

The digest posts to `SLACK_DIGEST_CHANNEL` what is hitting end of standard or extended support in the next 90 days.

`DIGEST_SERVICES` is an optional comma-separated list of slugs (`eks,rds-postgresql,lambda`). Set it to `all`, or leave it empty, to include every service. Unknown slugs are called out in the message so a typo is visible.

Invite the bot to the channel (`/invite @EOL Radar`) or Slack will reject the post.

You can schedule the digest in either of two ways (enable only one):

1. **In-process daemon scheduler (default):** runs at **14:00 UTC every Monday** (`DIGEST_CRON="0 14 * * MON"`) inside the bot server. Simple for single-instance / Docker Compose setups.
2. **Portable one-shot job (`digest` subcommand):** set `DIGEST_CRON=off` on the bot server and run the same binary or container image with the `digest` argument from your own scheduler—Kubernetes `CronJob`, systemd timer, ECS Scheduled Task, or host `cron`. This keeps Slack credentials inside your own runtime environment and lets the bot server run stateless with multiple replicas and rolling updates.

```bash
# Container one-shot
docker run --rm --env-file .env ghcr.io/fjcruzer/eolradar-bot:latest digest

# Built Node CLI
npx eolradar-bot digest
```

## How it is split

```text
src/core       API client, /eol parsing, name matching, BotMessage, Block Kit
src/slack      request signatures, slash-command HTTP, Socket Mode, chat.postMessage
src/app.ts     /health, /healthz, /readyz, and /slack/commands
src/node       Node.js HTTP server, CLI entrypoint (serve / digest), environment
src/scheduler  in-process UTC cron scheduler
src/store      memory, JSON file, and SQLite stores
```

`BotMessage` is not Slack-specific. `src/core/block-kit.ts` is the Slack renderer. A Microsoft Teams adapter can call `runCommand` (`src/core/commands.ts`) and `buildDigest` (`src/core/digest.ts`) and render the same message as an Adaptive Card, without changing the API client or the matcher.

Slash-command replies are ephemeral (only the person who asked sees them). The digest is a normal channel message.

## Deployment options

| Mode | What runs |
| --- | --- |
| [Container](docs/self-hosting.md#container) | `docker compose up`. Image: `ghcr.io/fjcruzer/eolradar-bot`. |
| [Kubernetes / Helm](docs/self-hosting.md#kubernetes-and-helm) | `deploy/kubernetes/` and `deploy/helm/eolradar-bot` (includes optional `CronJob`). |
| [Script / systemd](docs/self-hosting.md#script) | `npm run build && npm start` on Node.js 22+. Units in `deploy/systemd/`. |

Step-by-step setup, including Slack app manifests (HTTP vs. Socket Mode) and all environment variables, is in [docs/self-hosting.md](docs/self-hosting.md).

## Quick start (local)

```bash
npm ci
npm test
cp .env.example .env
# edit .env with your Slack tokens
npm run dev
```

`GET /healthz` returns `{"ok":true}`. To trigger the weekly digest once:

```bash
npm run digest
```

## Security & behavior

The bot checks that the Slack timestamp is within five minutes and compares the HMAC with a fixed-time equality check. A bad signature gets HTTP 401. API failures become a short ephemeral message instead of a stack trace. Responses are cached for the `Cache-Control` `max-age` (300 seconds when the header matches the API docs). HTTP errors and `schema_version` other than `"1"` are not cached.

## Development

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

CI on pull requests runs those four plus container and Helm/Kubernetes smoke tests. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Aris Cruz.
