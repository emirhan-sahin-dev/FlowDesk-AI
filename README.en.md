<p align="center"><a href="README.md">Türkçe</a> &nbsp;|&nbsp; <strong>English</strong></p>

<h1 align="center">FlowDesk AI</h1>

<p align="center">A Turkish customer support desk with policy-based answers, live chat and human handoff.</p>

<p align="center">
  <a href="https://flowdesk-ai-demo.netlify.app/#try"><img src="docs/demo-en.svg" alt="Open live demo"></a>
</p>

<p align="center">
  <a href="https://flowdesk-ai-demo.netlify.app/">Support desk</a> ·
  <a href="https://flowdesk-ai-demo.netlify.app/#customer">Customer chat</a> ·
  <a href="docs/FlowDesk-AI.mp4">24-second walkthrough</a>
</p>

[![FlowDesk inbox showing the conversation, suggested reply and supporting store policies](docs/inbox.png)](https://flowdesk-ai-demo.netlify.app/)

A shopper received a cushion nine days ago. Can they still return it? FlowDesk checks the store’s 14-day policy, tells the shopper they have five days left and asks for confirmation before creating a sample return code. If an agent takes over in customer chat, they can see the conversation and the policy behind the answer.

Built by [Emirhan Şahin](https://github.com/emirhan-sahin-dev) with AI-assisted development.

[Download the offline demo](docs/FlowDesk-Demo.zip?raw=true) · [Turkish user guide](docs/KULLANIM.md) · [Integration guide](docs/integrations.md) · [Test notes](docs/verification.md)

## Try a conversation

The chat interface and examples are in Turkish. Start with **“Kargom teslim edildi görünüyor ama bana ulaşmadı.”** Then follow up with **“Komşularıma da sordum, bulamadım.”** The assistant uses the previous turn to move from an initial check to the next step. Expand a source under the reply to see the store policy.

- **Explore a purchase.** Open **Örnek siparişlerim** and select **Lina keten kırlent**. Ask for a return code, confirm, then ask when the refund arrives. The three fictional orders only change in this tab. No money moves.
- **Check the arithmetic.** Ask “Sepetim 850 TL. Ücretsiz kargo için ne kadar eksik?” Then add “150 TL daha eklersem?” The demo store offers free shipping above 1,000 TL, so one kuruş still separates the new total from free shipping.
- **Try the handoff.** Open [customer chat](https://flowdesk-ai-demo.netlify.app/#customer) and the [inbox](https://flowdesk-ai-demo.netlify.app/) in two tabs of the same browser. Ask about a duplicate payment. A pending authorization and two settled charges lead to different next steps. Selecting **Temsilciye bağlan** pauses automatic replies. You play the agent in the second tab.

### How the browser demo answers

A [Turkish classifier](model/README.md) trained on 333 synthetic examples, 11 store documents and a dialogue planner handle common questions on the device. The playground keeps turns in tab memory. The simulated inbox and customer chat use browser storage. Use fictional information throughout.

On the hosted **AI ile dene** page, **Karmaşık sorularda OpenAI desteği** is enabled by default. Switch it off for local processing. Eligible questions can travel through a Netlify Function to OpenAI with up to three previous customer questions and public store policies. The function has no access to the operator inbox. Filters for sensitive text are best effort. The sample orders, customer chat, modified knowledge base and offline ZIP use the local engine.

The gateway is limited to 20 attempts per day and 150 per calendar month across all visitors, using Istanbul time. Netlify Blobs keeps conditional slot markers. Attempts can consume a slot even when generation fails. If the quota is full, storage is unavailable, or a reply fails validation, the browser uses its local answer. See [hosting](hosting/README.md) for build steps and limitations.

## Open the demo without installing anything

Download the [demo ZIP](docs/FlowDesk-Demo.zip?raw=true), extract it, then open **FlowDesk-AI.html** in a current desktop browser. Use **Müşteri ekranı** to try the customer side in a second tab. This version includes example data and a local assistant. No account or API key is required.

## Try it locally

For a local stack with PostgreSQL, pgvector and Redis, run the following from the repository root with Docker Compose v2.

```sh
docker compose up --build
```

Open [the support desk](http://127.0.0.1:8000) and [the customer chat](http://127.0.0.1:8000/customer) in separate tabs. The initial demo signs into a synthetic workspace. No API key is needed. To stop the stack and retain data, run `docker compose down`.

For a lightweight SQLite instance, use Python 3.12 and Node.js 24 with npm. On Windows, double-click **Baslat.cmd** or run the following command on any supported platform.

```sh
python scripts/start.py
```

This launcher creates a virtual environment, installs the API dependencies, builds the web client if needed and opens the demo on loopback. Pass `--build` to recompile after web edits. It always selects local drafting and a dedicated SQLite file. Use the manual setup below to control provider and database settings.

> Demo mode grants access to a sample administrator account. Keep it on your own machine and use fictional data. The demo login after signing out is `demo@flowdesk.local` with password `Flowdesk!2026`.

### A two-minute review

1. In the customer tab, enter a sample name and email. Ask **“Ürünümü kaç gün içinde iade edebilirim?”** and start the conversation.
2. Open the new ticket in **Gelen kutusu**. The starter policy allows a return within 14 days. Check the linked source in the assistant pane.
3. Write an **İç not** and confirm that it stays out of the customer chat.
4. Select **Taslağı kullan**, edit the proposed reply and press **Gönder**. Verify that the approved message arrives in the other tab.
5. Resolve the ticket with **Çöz**. A new customer message reopens it. Try a complaint to exercise the priority rule.

## What the app handles

| Area | Behavior |
|---|---|
| Support desk | Search, status tabs, channel and assignee filters, internal notes, ownership, tasks and per-ticket draft separation. |
| Customer chat | In the FastAPI application, a visitor session grants access to one conversation for 24 hours. WebSockets synchronize approved messages. |
| Knowledge | Import text-based PDFs, Markdown or UTF-8 text. Editing a source invalidates drafts linked to it. |
| Assistant | Turkish intent and sentiment, department-specific configuration, suggested responses, explicit handoffs and evidence links. |
| Automation | A visual trigger/action editor assigns a department, raises priority or creates a task. The default rule creates a follow-up task for the team after 24 hours without a reply. |
| Team | Admin and agent roles, membership checks and workspace switching. Sample workspaces contain separate records. |
| Reporting | Live ticket distribution, assistant call counts and estimated provider usage. |
| Integrations | Authenticated, deduplicated webhook intake, public message feed, n8n workflow, Postman collection and three read-only MCP tools. |

![Building a rule for negative messages](docs/automations.png)

<details>
<summary>More product screens</summary>

![Knowledge base](docs/knowledge.png)
![Reports](docs/reports.png)
![Customer view in the portable demo](docs/visitor.png)
<img src="docs/mobile.png" width="320" alt="Mobile conversation view">
<img src="docs/customer.png" width="320" alt="Mobile customer contact form">

</details>

## Architecture

The FastAPI service serves the exported Next.js client and API on one origin. A workspace is the transaction boundary. Each change updates its stored snapshot and revision. WebSockets notify connected clients when data changes. An authorized client fetches the current state after an event. Redis relays these notifications between processes, and periodic revision checks allow recovery if a notification is missed.

```mermaid
flowchart TD
  C[Customer chat] --> V[Visitor session]
  W[External workflow] --> H[Webhook and event ID check]
  V --> S[FastAPI ticket service]
  H --> S
  D[Next.js operator desk] --> S
  S --> R[Rules and reminders]
  S --> A[Assistant and retrieval]
  A --> L[Local extractive drafts]
  A --> O[Optional OpenAI and pgvector]
  R --> DB[(SQLite or PostgreSQL)]
  S --> DB
  DB --> B[Revision checks and Redis]
  B --> X[WebSocket updates]
  X --> D
  X --> C
```

| Layer | Implementation |
|---|---|
| Interface | Next.js static export, React, TypeScript, Tailwind CSS, Lucide and a self-hosted Inter font |
| Service | Python, FastAPI, Pydantic, Uvicorn, WebSockets and pypdf |
| Persistence | SQLite for local development or PostgreSQL via psycopg, optional pgvector embedding cache and Redis Pub/Sub |
| Assistant | Turkish lexical retrieval, optional OpenAI Responses API, structured output and a read-only linked-order function |
| Verification | Pytest, Playwright, Postman and a GitHub Actions workflow for building, testing and container smoke checks |

### How drafts are grounded

The local engine ranks overlapping passages and extracts a relevant sentence. The browser build combines a trained intent classifier with a TypeScript dialogue planner and passage retrieval. It distinguishes elapsed return time from refund processing and can calculate the shipping threshold in kuruş. The optional provider path can re-rank evidence using embeddings and asks the model for a typed response. Unknown source IDs and invalid responses trigger the local fallback. In the FastAPI application, visitor messages use local drafting until a signed-in operator requests another analysis.

In the server application, orders arrive as trusted webhook metadata or demo fixtures. The model can read only the order linked to the current ticket. A signed-in operator must review and send each server draft. The assistant has no access to a real cancellation or payment system. The built-in web chat delivers operator replies. WhatsApp, Instagram and email are channel labels until an external provider is connected.

See [docs/integrations.md](docs/integrations.md) for provider settings, information handling, MCP commands and the [n8n](integrations/flowdesk-n8n.json) and [Postman](integrations/FlowDesk.postman_collection.json) imports.

## Development and verification

Activate a Python 3.12 virtual environment before installing dependencies. On Windows use `.venv\Scripts\activate` in Command Prompt, or run `source .venv/bin/activate` in a POSIX shell.

```sh
python -m pip install -r backend/requirements.txt
python -m pytest -q backend
node scripts/train-intent.mjs --check
node scripts/evaluate-intent.mjs
node --test scripts/*.test.mjs
cd web
npm ci
npm run build
npm run check
npm run demo
npx playwright install chromium --only-shell
npm test
cd ..
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

- [Interactive API documentation](http://127.0.0.1:8000/docs) and [service health](http://127.0.0.1:8000/api/health) are available while the service is running.
- `web/demo/index.html` is a self-contained, keyless browser simulator. It stores fictional records in local storage. The **Müşteri ekranı** link opens a second tab. The simulator includes no API credentials or server authentication.
- For independent development, rebuild the static client after changes. Running the Next.js dev server alone supplies no API. Automated browser tests start their own isolated server.
- The workflow at [verify.yml](.github/workflows/verify.yml) builds the app, tests it with disposable services and makes the standalone demo available as an Actions artifact.

## Deployment boundaries

This implementation targets a small support team and local evaluation. It uses a per-workspace JSON snapshot and returns complete authorized workspace state to operators. Large inboxes would need pagination, narrower queries and a different write boundary. Generation can keep a write transaction open while waiting for a provider. Plan for a job queue before scaling.

For a private install, start with a fresh database, set `DEMO_MODE=false`, provide `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` of at least 12 characters, and replace the example database password before initialization. Compose reads a local `.env` based on [.env.example](.env.example). The manual server reads process environment variables. Keep credentials out of source control. Use a URL-safe database password for the interpolated connection string. Disable customer entry if unused. For a network deployment, configure TLS and secure cookies, restrict access, review file and contact data retention, and verify backups and provider permissions. The included Compose configuration binds only to loopback.

See [third-party notices](docs/THIRD_PARTY.txt) for the bundled browser assets.
