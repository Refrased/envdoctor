# Contributing to envdoctor

Thanks for helping. envdoctor is deliberately small: zero dependencies, Node.js 18+, plain CommonJS, no build step. Please keep it that way — a fix that needs a new dependency needs a very good reason.

## Getting started

```sh
git clone https://github.com/Refrased/envdoctor.git
cd envdoctor
npm test
node bin/envdoctor.js --env examples/.env --example examples/.env.example
```

There is nothing to install: the test suite uses Node's built-in test runner (`node:test`).

## Making a change

1. Add or update a test in `test/` that fails without your change.
2. Run `npm test` — everything must pass.
3. Try the CLI by hand against `examples/` and your own fixture.
4. If you change output, flags or exit codes, update the README in the same change. Demo output in the README must be real captured output, not hand-written.

## Ground rules

- **Never print a value.** Issue messages may contain key names, file names and line numbers only. A test enforces this; keep it passing.
- **Exit codes are an API:** `0` ok, `1` issues, `2` usage/file error. Don't repurpose them.
- **Errors vs warnings:** things that will break an app or leak a secret are errors. Things that are drift or hygiene are warnings and only fail with `--strict` / `--ci`.
- **No personal data in fixtures.** Example values must be obviously fake.
- Keep messages plain and actionable: say what is wrong and, where it helps, what to do about it.

## Reporting bugs

Use the bug report template. Include your Node version, OS, the exact command, and the output — envdoctor never prints values, so its output is safe to paste. If you can, include a minimal `.env` / `.env.example` pair with fake values that reproduces it.
