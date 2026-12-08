# Contributing

Thanks for looking at EOL Radar Bot. The project is MIT licensed, copyright Aris Cruz.

## Development

```bash
npm ci
cp .env.example .env
npm test
npm run lint
npm run typecheck
npm run build
```

`npm run dev` starts the server locally with `tsx`. Slack cannot reach localhost unless you use a tunnel or Socket Mode, so signature checks are covered by unit tests. A request to `http://localhost:8080/healthz` should return `{"ok":true}`.

Do not commit `.env`, tokens, or signing secrets.

## Layout

- `src/core` fetches the [EOL Radar JSON API](https://eolradar.dev/api/), parses `/eol` text, matches service names, and builds a `BotMessage`.
- `src/core/block-kit.ts` renders that message as Slack Block Kit.
- `src/slack` verifies Slack signatures, accepts slash commands, speaks Socket Mode, and calls `chat.postMessage`.
- `src/app.ts` is the HTTP app (`/health`, `/healthz`, `/readyz`, `/slack/commands`).
- `src/node` is the Node.js HTTP server, CLI entrypoint (`serve` / `digest`), and environment config.
- `src/scheduler.ts` is the in-process UTC cron scheduler.
- `src/store` is the key-value store (memory, JSON file, or SQLite).

A Microsoft Teams adapter should call `runCommand` and `buildDigest`, then render `BotMessage` itself (for example as an Adaptive Card). It should not need to change the API client or the matcher.

## Tests

Vitest covers command parsing, fuzzy matching, message formatting, Block Kit limits, API parsing, cache TTL, Slack signature checks, stores, and the scheduler. Fixtures in `test/fixtures` are trimmed snapshots of the public API (schema version `"1"`). Refresh them from:

- `https://eolradar.dev/api/v1/services.json`
- `https://eolradar.dev/api/v1/services/eks.json`
- `https://eolradar.dev/api/v1/upcoming.json`

Keep fixtures small. If `schema_version` changes, update the parser and the fixtures together. Do not point tests at the live API.

## Pull requests

GitHub Actions runs `npm run lint`, `npm test`, `npm run typecheck`, and `npm run build` on every pull request. A second job builds the container, calls `/healthz` and `--help`, renders the Helm chart, and applies the Kubernetes manifests to a kind cluster.
