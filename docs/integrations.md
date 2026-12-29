# Integrations and assistant behavior

The browser demo works on its own. For these integrations, run the API as described in the [project guide](../README.en.md). Examples assume a disposable local instance at `http://127.0.0.1:8000`.

## Which features run where?

| Capability | Portable HTML | API with local assistant | API with OpenAI |
|---|---|---|---|
| Drafts | Turkish rules and sentence matching in the browser | Turkish intent and sentiment rules, ranked text passages and extractive replies | Responses API with a validated schema and read-only order tool |
| Knowledge | Article editor, plain text | PDF text, Markdown and UTF-8 text | Same inputs, with optional pgvector retrieval |
| Accounts | Local profiles for assignment | Sessions, roles and workspace access | Same as the local API |
| Automation | Local updates, idle rules on load or mutation | Server events and a scheduled idle check | Same as the local API |
| Connectors | No network access | Webhook, n8n template, MCP and real-time updates | Same as the local API |
| Storage | Browser local storage when available, otherwise memory | SQLite or PostgreSQL | SQLite or PostgreSQL |

Use sample data in the portable demo. It stores records on the current device, may lose changes in a restricted viewer, and provides no authentication. Use the account menu to reset the demo. A conversation's channel label alone does not connect a messaging provider.

Open [the customer view](http://127.0.0.1:8000/customer) in a second browser window to try the local web chat. Anonymous submissions always use the local assistant, even with OpenAI enabled. A signed-in operator can explicitly request a fresh analysis on a connected workspace.

## Run the Postman collection

Import [FlowDesk.postman_collection.json](../integrations/FlowDesk.postman_collection.json). Set `baseUrl` to the local origin without a trailing slash. Run **Demo desk** in order with cookies enabled. It opens a session, creates a ticket, drafts a reply, adds a private note and a task, resolves the ticket and signs out. Each run creates test records.

The optional **Webhook connector** folder demonstrates linked orders and duplicate protection. Set `webhookSecret` locally to the server's `WEBHOOK_SECRET` value. Keep it out of shared collection exports. This folder can also run against a non-demo instance with test records.

## Receive and read messages

Set `WEBHOOK_SECRET` to a long random value in the API environment, then restart it. You can generate one locally with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. The connector stays disabled without the secret. `WEBHOOK_WORKSPACE` defaults to `nova` and binds the credential to exactly one workspace. A holder of this credential can read public conversations for that workspace. Keep the credential on your trusted integration server and use HTTPS off the development machine.

The following PowerShell example assumes the same value has been placed in the calling shell's `WEBHOOK_SECRET` environment variable.

```powershell
$url = 'http://127.0.0.1:8000/api/webhooks/nova'
$headers = @{ Authorization = "Bearer $env:WEBHOOK_SECRET" }
$event = @{
  eventId = 'demo-store-008'
  name = 'Deniz Kaya'
  email = 'deniz@example.test'
  channel = 'Web'
  subject = 'Sipariş takibi'
  body = 'Siparişim hâlâ gelmedi. İptal edebilir miyim?'
  order = @{
    id = 'NS-4821'
    product = 'Luna masa lambası'
    status = 'Hazırlanıyor'
    amount = '1849 TRY'
  }
}
$payload = [Text.Encoding]::UTF8.GetBytes(($event | ConvertTo-Json))
$result = Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body $payload
Invoke-RestMethod -Method Get -Uri "$url/$($result.ticketId)" -Headers $headers
```

Only include `order` when your integration authenticated the customer and fetched the record from a trusted store. FlowDesk does not verify external order ownership. A repeat of the same `eventId` in the same workspace returns `duplicate: true` and the original ticket ID. For a follow-up, send only these three fields with a new event ID and the ticket ID from the first response.

```json
{"eventId":"demo-store-009","ticketId":"1043","body":"Ücret iadesi kaç gün sürer?"}
```

To relay an operator's approved response, read the conversation through the GET endpoint and forward unseen messages with `from: agent`. Keep a cursor or a set of delivered message IDs in your connector. The public feed excludes internal notes and unapproved drafts. FlowDesk itself never sends messages to WhatsApp, Instagram or an email provider.

## Connect n8n

1. Import [flowdesk-n8n.json](../integrations/flowdesk-n8n.json) into n8n. It starts inactive and contains no credentials.
2. In **Open FlowDesk ticket**, select an HTTP Header Auth credential. Use the header name `Authorization` and the value `Bearer YOUR_FLOWDESK_SECRET`. Replace the example URL with an API address reachable **from n8n**. A container's loopback address refers to the container itself.
3. In **Authenticated form**, select a separate Header Auth credential for incoming requests, for example `X-Intake-Key` with its own random secret. Never embed either secret in a public form or browser bundle.
4. Run **Run sample**. The request appears in the inbox. Running it again with the same sample ID exercises deduplication.
5. To test the form branch, listen for a test event and have a trusted server send the example below to the displayed webhook URL with the intake credential. Only publish the workflow when you have verified the result and restricted ingress.

```json
{
  "eventId": "form-015",
  "name": "Deniz Kaya",
  "email": "deniz@example.test",
  "subject": "İade",
  "body": "Siparişimi kaç gün içinde iade edebilirim?"
}
```

The workflow forwards the five listed fields and sets the channel to Web. It intentionally omits external order data. Each distinct input needs a unique stable ID, including when retries occur.

## Use the read-only MCP server

Run `python -m backend.mcp_server` from the project root in a Python environment containing the backend requirements. The process waits for an MCP client on stdio. Configure the client to launch that command with the variables below. A client that does not support a working directory can launch the absolute path to `backend/mcp_server.py` instead.

| Environment variable | Value |
|---|---|
| `FLOWDESK_URL` | `http://127.0.0.1:8000` locally. Use HTTPS for remote hosts. |
| `FLOWDESK_USER` | Email of a dedicated agent account in the intended workspace |
| `FLOWDESK_PASSWORD` | Account password supplied privately by the client |

The server signs in for a single read and signs out afterward. It uses the account's default workspace. Calls cannot choose a different workspace. The service account can read the full state internally, so treat the host as trusted.

| Tool | Example input | Result |
|---|---|---|
| `queue_summary` | `{}` | Ticket counts by status and unresolved urgent count |
| `ticket_status` | `{"ticket_id":"1042"}` | Status, department and priority, with no messages or contact details |
| `search_knowledge` | `{"query":"Garanti süresi"}` | Up to three excerpts from the knowledge base |

These tools never edit a conversation. The client receives the selected knowledge excerpts. Do not index documents you would not share with the client.

## Enable model-backed drafts

1. Start with a separate, non-demo database and configure an admin account. Add a knowledge article and enable an assistant for the ticket's department or for **Tümü**. The department-specific agent wins. A disabled agent never runs.
2. Set `OPENAI_API_KEY` only on the server. `OPENAI_MODEL` defaults to `gpt-5.4-mini`. Demo workspaces additionally require an explicit `ENABLE_DEMO_OPENAI=true` to permit paid requests. Keep such an instance private.
3. For semantic re-ranking, configure PostgreSQL with the `vector` extension available. The optional embedding model defaults to `text-embedding-3-small` with 512 dimensions. The app attempts to create the extension and cache table on first use. A database administrator may install the extension in advance.
4. Ask a question and compare the draft to its sources. The assistant uses the latest inbound message, relevant recent customer context, the selected tone, optional model instructions and retrieved evidence. The order tool accepts no identifier and can only return the linked ID, product and status. Neither refund nor payment actions are available. Operators review the draft before replying.

### Retrieval and fallback

The server splits the current workspace's articles into overlapping 900-character passages. Turkish word prefixes, titles and intent terms rank the passages. With the embedding provider enabled, up to 32 candidates receive additional cosine similarity scores. The final prompt includes at most three distinct documents. Unknown source IDs, invalid output, provider failures and unsupported completion claims trigger a local fallback. Without evidence the local assistant can flag a human handoff. These are heuristics and cannot guarantee correctness.

The model receives selected customer text, document passages, assistant preferences and, when relevant, linked order fields. A basic filter masks common phone and email formats in the customer message. Private notes and contact fields are excluded. This filter does not anonymize arbitrary content. Use synthetic data for demos. Stored vector cache entries contain a digest, model, workspace and embedding. An edited or removed passage is excluded from subsequent searches, but its old cache entry may remain. To remove cached embeddings, clean the relevant workspace's rows in `flowdesk_embeddings` during maintenance.

The assistant counter tracks suggestion attempts. The token and USD totals estimate provider usage from responses received, including tool calls and embeddings. They exclude local drafting and may differ from billing. Adjust `OPENAI_INPUT_USD_PER_MILLION`, `OPENAI_OUTPUT_USD_PER_MILLION` and `OPENAI_EMBEDDING_USD_PER_MILLION` to match your provider's current rates.

### Verify without paid requests

Run `python -m pytest backend/test_intelligence.py -q`. The suite mocks the external API. If `TEST_VECTOR_DATABASE_URL` points to an empty, disposable pgvector database, an extra test checks real cosine search, cache reuse and tenant separation. This test creates database objects and sample rows.

See the OpenAI guides for [tool calls](https://developers.openai.com/api/docs/guides/function-calling), [structured replies](https://developers.openai.com/api/docs/guides/structured-outputs) and [embeddings](https://developers.openai.com/api/reference/resources/embeddings/methods/create/).
