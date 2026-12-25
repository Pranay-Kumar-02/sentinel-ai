# Contributing

Thank you for helping. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
Security problems go to the address in [SECURITY.md](SECURITY.md), not into an issue.

## Before you start

Open an issue first for anything larger than a small fix, so that nobody works for nothing.

## Set up

The steps are under [Getting Started](README.md#getting-started). No key is needed to run the tests.

```
cd backend  && python -m pytest -q
cd frontend && npm test && npm run lint && npm run build
```

## What a change needs

- One topic per pull request, with a test that fails without it.
- No invented data. If a source did not answer, the page says so.
- A short note on what you checked and what you did not.
- No real personal data, passwords or live malware in tests. Use names under `.example`.
- A new outside service, or anything newly stored, is added to `frontend/src/pages/Privacy/index.jsx` in the same change, after reading the terms of that service.
- A new library has a licence that fits, and is added to [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

By contributing you agree that your work is published under the [MIT licence](LICENSE).
