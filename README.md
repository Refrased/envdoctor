# envdoctor

**Your app didn't crash because of your code. It crashed because of a missing env var. envdoctor finds it in one command — before production does.**

[![Node >= 18](https://img.shields.io/badge/node-%3E%3D18-ff4655)](https://nodejs.org)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-ff4655)](#features)
[![MIT](https://img.shields.io/badge/license-MIT-ff4655)](LICENSE)

Every project has a `.env.example` that is supposed to describe every variable the app needs, and a `.env` that is supposed to match it. They drift. Someone adds `STRIPE_SECRET_KEY` to the example and forgets their own `.env`. Someone copies the example and leaves `API_KEY=your-key-here` in place. Someone defines `NODE_ENV` twice. The app boots fine locally and dies on deploy — or worse, boots with the wrong value.

envdoctor compares the two files and tells you exactly what is wrong, in plain language, with line numbers. It never prints a value, so it is safe to run in CI logs.

## See it

Real output, run against the deliberately broken fixture in [`examples/`](examples/):

```console
$ envdoctor
envdoctor  .env vs .env.example

  ✕ missing      JWT_SECRET — in .env.example but missing from .env
  ✕ missing      STRIPE_SECRET_KEY — in .env.example but missing from .env
  ✕ placeholder  API_KEY — still has a placeholder value in .env — replace it with the real value (line 3)
  ✕ empty        PORT — set in .env but empty (line 4)
  ✕ duplicate    NODE_ENV — defined 2 times in .env (lines 5, 6); only the last one is used (line 6)
  ✕ malformed    malformed line in .env (no "=" found) (line 8)
  ! extra        DEBUG_EXTRA — in .env but not in .env.example — add it to the example or remove it (line 7)

6 errors, 1 warning  (6 variables in .env.example)
Fix the errors above, then run envdoctor again.
```

And when everything matches:

```console
$ envdoctor
envdoctor  .env vs .env.example

  ✓ 6 variables checked — .env matches .env.example.

All good. No issues found.
```

## Install

> **Honest status:** envdoctor is not on npm yet. Until it is, install it straight from GitHub — the commands below work today. Once it is published, `npx envdoctor` will be the one-liner.

```sh
# Run it once, no install:
npx github:Refrased/envdoctor

# Or install it globally:
npm install -g github:Refrased/envdoctor
envdoctor

# Or add it to a project as a dev dependency:
npm install -D github:Refrased/envdoctor
npx envdoctor --ci
```

Requires Node.js 18 or newer. Works on Windows, macOS and Linux. Zero dependencies — nothing else gets installed.

## Usage

Run it in your project root, where `.env` and `.env.example` live:

```sh
envdoctor
```

| Option | What it does |
| --- | --- |
| `--env <path>` | Env file to check (default: `.env`) |
| `--example <path>` | Template file to check against (default: `.env.example`) |
| `--json` | Machine-readable JSON output |
| `--strict` | Warnings fail the run too |
| `--ci` | CI mode: no colors, warnings fail (implies `--strict`) |
| `--no-color` | Disable colors (`NO_COLOR` is also respected) |
| `-h`, `--help` | Show help |
| `-v`, `--version` | Show version |

```sh
envdoctor --env .env.local --example .env.example
envdoctor --ci        # in a pipeline
envdoctor --json      # feed it to something else
```

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | No errors (and no warnings with `--strict` / `--ci`) |
| `1` | Issues found |
| `2` | Usage or file error (missing file, unknown option) |

### JSON output

`--json` prints one object — handy for scripts and dashboards:

```json
{
  "ok": false,
  "strict": false,
  "ci": false,
  "files": { "env": ".env", "example": ".env.example" },
  "summary": {
    "checked": 6,
    "errors": 6,
    "warnings": 1,
    "byType": { "missing": 2, "placeholder": 1, "empty": 1, "duplicate": 1, "malformed": 1, "extra": 1 }
  },
  "issues": [
    { "severity": "error", "type": "missing", "key": "JWT_SECRET", "file": ".env", "line": null, "message": "in .env.example but missing from .env" }
  ]
}
```

## Features

- **Missing variables** — in `.env.example` but not in your `.env`. The classic deploy-killer.
- **Placeholder values** — `changeme`, `your-key-here`, `xxx`, `TODO`, `<insert-key>` and friends, still sitting in your real `.env`.
- **Empty values** — `PORT=` counts as set to most parsers and breaks things quietly. Flagged.
- **Duplicate keys** — defined twice, only the last one wins. Now you know.
- **Extra variables** — in `.env` but not documented in the example, so the next person to clone the repo won't know they exist. (Warning; fails with `--strict`.)
- **Malformed lines** — no `=`, invalid key names, unterminated quotes. Reported by line number, never by content.
- **Secrets about to be committed** — errors if your `.env` is tracked by git, warns if it isn't covered by `.gitignore`, and flags real-looking secrets (known key shapes like `sk-…`, `ghp_…`, `AKIA…`, JWTs, private keys) sitting in `.env.example`, the file that is *meant* to be committed.
- **Values are never printed.** Only key names and line numbers — safe for CI logs, screenshots and bug reports.
- **Zero dependencies, one command.** No config file, no setup. Colors on a TTY, plain output when piped, `NO_COLOR` respected.
- **Real dotenv syntax** — `export KEY=value`, quoted and multi-line values, inline comments, CRLF and BOM all parse correctly.

## Use it in GitHub Actions

Catch env drift on every pull request. This checks that `.env.example` itself is sane and that a freshly copied `.env` would pass the structural checks; point `--env` at whatever file your pipeline generates:

```yaml
name: env check
on: [push, pull_request]

jobs:
  envdoctor:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      # Until envdoctor is on npm, run it from GitHub:
      - run: npx --yes github:Refrased/envdoctor --ci
```

In CI, a common pattern is generating `.env` from your platform's secrets first, then running `envdoctor --ci` so a missing secret fails the build with a readable message instead of crashing the deploy.

## Roadmap

- [ ] Publish to npm so `npx envdoctor` just works
- [ ] `--fix` to append missing variables (as placeholders) to `.env`
- [ ] Check multiple env files in one run (`.env`, `.env.local`, `.env.production`)
- [ ] Optional value-format checks (URLs, ports, booleans) declared in `.env.example` comments
- [ ] Pre-commit hook recipe

Ideas and bug reports are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Refrased — [refrased.dev](https://refrased.dev)

---

If envdoctor saved you a broken deploy, a ⭐ on the repo helps other developers find it.
