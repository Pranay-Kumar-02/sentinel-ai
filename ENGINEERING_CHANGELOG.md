# Engineering Changelog

## 2026-12-21 — P0: dependency security, tests, CI (`chore/p0-deps-tests-ci`)

**Security**
- Backend: pillow 12.2.0 → 13.0.0, certifi 2026.6.17 → 2026.10.18, anyio 4.14.0 → 4.14.2, urllib3 2.7.0 → 2.8.0, dnspython 2.8.0 → 2.9.2. Pillow decodes anonymous uploads and carried critical decoder advisories.
- Frontend: `npm audit fix` within existing semver ranges (16 advisories → 0). The critical Vite items only affected the dev server.

**Tooling**
- `backend/requirements.txt` re-encoded from UTF-16 to UTF-8 so Dependabot and pip-audit can read it.
- Added `backend/requirements-dev.txt`, `backend/pytest.ini` (strict xfail), frontend `npm test` (Vitest).
- Added GitHub Actions CI (backend tests + pip-audit; frontend tests, build, npm audit; lint reported but non-blocking until the existing 89 errors are fixed) and Dependabot.

**Tests**
- Backend: 41 tests. Network is blocked and API keys are blanked in every test.
- Frontend: 18 tests for the risk calculator.
- Known bugs captured as expected failures rather than fixed in this change: typosquat detection (brand in a subdomain is missed, brand substrings flag real sites; 7 cases) and the UI risk score reading the wrong response shape (2 cases).

**Decisions**
- Bumped to the first fixed version of each package instead of the latest, to keep the change small and reviewable.
- Lint is non-blocking for now: making it blocking means fixing 89 existing errors first, which is a separate change.
- No application behaviour changed in this branch.
