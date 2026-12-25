# Examples

`.env.example` is the template. `.env` is a deliberately broken fixture —
every value in it is fake — with one of almost everything envdoctor catches:
a placeholder key, an empty `PORT`, a duplicated `NODE_ENV`, an extra
`DEBUG_EXTRA`, a malformed line, and two variables missing entirely
(`JWT_SECRET`, `STRIPE_SECRET_KEY`).

Try it from the repo root:

```sh
node bin/envdoctor.js --env examples/.env --example examples/.env.example
```

Note: because this fixture `.env` is committed on purpose, envdoctor will
also (correctly) complain that it is tracked by git when you run it inside a
clone. That is the check working as designed — a real `.env` should never be
committed. The root `.gitignore` carries a narrow exception for this fixture
only.
