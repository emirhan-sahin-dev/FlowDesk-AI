# Hosted playground

Run these commands from the repository root with Node.js 24.

```sh
npm ci --prefix web
npm run demo --prefix web
npm ci --prefix hosting
npm run prepare-site --prefix hosting
node --test scripts/*.test.mjs
```

The offline HTML stays in `web/demo`. The last build step creates a separate `hosting/public` directory and writes the public policy IDs and text into `netlify/functions/policies.json`. The generated files are ignored by Git. Run the preparation step before deploying the prepared `hosting` directory with its package files, helper modules, functions and `netlify.toml`. Publish only `public`. Keep `node_modules`, credentials, the workspace seed and all operator data outside the published directory.

The hosted page starts with a browser answer. For selected messages it calls the same-origin endpoint `POST /api/support`. The request carries a list of one to four customer questions (1,250 characters combined). The function uses Netlify AI Gateway's injected OpenAI settings, disables SDK retries and requests a structured reply with storage disabled. It checks source IDs, numeric claims, sensitive requests and common false claims of completed actions. These heuristics cannot establish the truth of every sentence. Never use personal data in this demo.

An IP limit slows bursts. Before inference the function must claim both a daily and a monthly slot in the site-wide Blobs store. Each slot is created conditionally, so concurrent requests cannot share one. Clock boundaries use Europe/Istanbul. Slot values contain only a marker. Never clear the store to reset usage during an active period. The limits count requests, not hosting credits. Only enable model access on an account with an appropriate billing policy.

If the function is missing, times out or rejects a response, the page retains the browser answer. The checkbox disables future requests. A local preview with no gateway credentials is expected to use the browser answer. The downloadable HTML has no hybrid-mode marker.
