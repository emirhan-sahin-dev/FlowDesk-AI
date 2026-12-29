# Verification notes

These are local verification results from 29 December 2026. All checks used disposable records and synthetic orders. The Postman, n8n and MCP integration checks below were performed for the initial release. The latest browser build and dialogue tests ran locally. The full database suite runs in CI with disposable services.

| Check | Result | Scope |
|---|---:|---|
| Clean dependency install and frontend build | Passed | Node.js 24, npm ci, Next.js export, strict TypeScript, offline HTML bundle |
| Pytest | 66 passed locally, 2 service checks skipped | HTTP API, sessions, roles, visitor isolation, file parsing, reminders, event replay, retrieval and mocked provider behavior |
| Playwright | 28 passed | Desktop and mobile layouts, agent takeover, simulated returns, browser isolation, provider fallback and offline use |
| Assistant and gateway | 60 passed | Turkish follow-ups, mixed questions, corrections, carts and returns, order confirmations, sensitive text filters, answer checks and concurrent daily and monthly limits |
| Intent evaluation | 50/57 top-label matches | Disjoint hand-written questions, classifier only. See [evaluation notes](../model/README.md). |
| PostgreSQL 16.2, pgvector and Redis | Included in Pytest | Real services, tenant-scoped embedding cache, duplicate webhook delivery, cross-process WebSocket updates |
| Postman via Newman | 16 assertions passed | 13 requests with local credentials across demo and connector folders |
| MCP | 3 tools exercised | Read-only tool calls over stdio against a local FastAPI instance |
| n8n 2.50.21 | Both entry points exercised | Manual sample and authenticated form intake, invalid credentials, duplicate event and order-field filtering |

## Reproduce

Use the commands in the [README](../README.en.md). Backend tests run in isolated SQLite files by default. Two tests are conditional on disposable network services. Set all three variables below in the test shell to include them.

- `TEST_DATABASE_URL` points to a disposable PostgreSQL database.
- `TEST_VECTOR_DATABASE_URL` points to a disposable PostgreSQL database with the vector extension available. The same test database can be used.
- `TEST_REDIS_URL` points to a test Redis instance.

Browser tests start a temporary Uvicorn instance on port 8964 and use the built web client. The suite uses Chromium. Set `CHROMIUM_PATH` only to use a separately installed compatible browser. Setting `GALLERY=1` regenerates product screenshots from the disposable test data. Setting `TOUR_FRAMES` to a directory saves the nine frames of the guided browser walkthrough.

## Limits

The automated tests use controlled responses for embedding and generation. A separate synthetic check on the hosted playground returned an OpenAI answer with a valid policy reference. Another generated answer was rejected by the validator. Neither check measures general answer quality. Billing and third-party channel delivery were outside the test suite. No customer contact was made. The tests exercised PostgreSQL and Redis directly. The [first GitHub-hosted run](https://github.com/emirhan-sahin-dev/FlowDesk-AI/actions/runs/52593088425) passed the Docker smoke test for the initial release. This revised build was tested locally without a Docker daemon. Check the repository Actions tab for the status of later pushes. The CI workflow includes the container startup check. Windows startup is provided as a convenience wrapper around the Python launcher. Windows itself was not available for this test run.

Two dependency warnings appeared in the isolated Python environment, one about a Pydantic settings forward reference and one about the Starlette test client's HTTP transport. Neither produced a failed test. Revisit these when upgrading the pinned dependencies.
