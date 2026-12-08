#!/usr/bin/env node
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const entryUrl = new URL("../dist/server.js", import.meta.url);
if (!existsSync(fileURLToPath(entryUrl))) {
  console.error("eolradar-bot is not built. From the repository, run: npm run build");
  process.exit(1);
}

await import(entryUrl.href);
