import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import postcss from "postcss";
import tw from "@tailwindcss/postcss";
import { resolve } from "node:path";
const cssBase = resolve("app/globals.css");
const styles = await postcss([tw()]).process(await readFile(cssBase, "utf8"), {
  from: cssBase,
});
const all =
  styles.css +
  "\n" +
  (await readFile("app/desk.css", "utf8")) +
  "\n" +
  (await readFile("components/tools.css", "utf8")) +
  "\n" +
  (await readFile("components/visitor.css", "utf8"));
const result = await build({
  stdin: { contents: all, loader: "css", resolveDir: resolve("app") },
  bundle: true,
  loader: { ".woff2": "dataurl" },
  write: false,
  minify: true,
});
const js = await build({
  entryPoints: ["demo.tsx"],
  bundle: true,
  minify: true,
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "inline",
});
const notices = await Promise.all(
  [
    "@fontsource-variable/inter",
    "react",
    "react-dom",
    "lucide-react",
    "tailwindcss",
  ].map(
    async (pkg) =>
      pkg + "\n" + (await readFile("node_modules/" + pkg + "/LICENSE", "utf8")),
  ),
);
const html =
  '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FlowDesk AI · Türkçe destek asistanı</title><meta name="description" content="Mağaza politikalarına dayalı yanıtları dene. İade, teslimat ve ödemeyle ilgili sorular sor, cevapların kaynaklarını incele."><style>' +
  result.outputFiles[0].text +
  '</style></head><body><div id="root"></div><script>' +
  js.outputFiles[0].text.replaceAll("</script", "<\\/script") +
  "</script><!--\n" +
  notices.join("\n\n").replaceAll("-->", "-- >") +
  "\n--></body></html>";
await mkdir("demo", { recursive: true });
await writeFile("demo/index.html", html);
