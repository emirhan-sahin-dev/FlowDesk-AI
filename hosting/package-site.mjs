// Netlify distribution contains only the browser demo and public policies.
// Build the offline version first (cd web && npm run demo).
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const html = await readFile("../web/demo/index.html", "utf8");
const js = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
if (!js || !css) throw Error("Missing demo scripts or styles");
const hash = (data) => createHash("sha256").update(data);
const src = "sha256-" + hash(js).digest("base64");
const stylesheet = "flowdesk-" + hash(css).digest("hex").slice(0, 12) + ".css";
const policy =
  "default-src 'none'; script-src '" +
  src +
  "'; style-src 'self'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-src 'none'";
const page = html
  .replace(
    "<title>",
    '<meta name="flowdesk-mode" content="hybrid"><meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '"><title>',
  )
  .replace(
    /<style>[\s\S]*?<\/style>/,
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/' +
      stylesheet +
      '">',
  );
const headers = `/*
  Content-Security-Policy: ${policy}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Cache-Control: public, max-age=0, must-revalidate
`;
const { articles } = JSON.parse(await readFile("../backend/seed.json", "utf8"));
await mkdir("public", { recursive: true });
await Promise.all([
  writeFile("public/_headers", headers),
  writeFile("public/index.html", page),
  writeFile("public/" + stylesheet, css),
  copyFile("favicon.svg", "public/favicon.svg"),
  writeFile(
    "netlify/functions/policies.json",
    JSON.stringify(articles.map(({ id, body }) => ({ id, body }))),
  ),
]);
