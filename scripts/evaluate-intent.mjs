import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { predict } from "../web/intent.ts";
import { features } from "../web/features.ts";
const load = (name) =>
  readFileSync(new URL("../model/" + name + ".tsv", import.meta.url), "utf8")
    .trim()
    .split(/\r?\n/)
    .flatMap((line) => {
      const [label, list] = line.split("\t");
      return list.split("|").map((text) => ({ text, label }));
    });
const key = (s) => [...features(s).keys()].sort().join(" ");
const training = load("train");
const seen = new Set(training.map((t) => key(t.text)));
const rows = load("eval");
let hits = 0,
  high = 0,
  accepted = 0;
const unique = new Set();
for (const { text, label } of rows) {
  assert(!seen.has(key(text)), "Training phrase reused in evaluation: " + text);
  assert(!unique.has(key(text)), "Duplicate evaluation: " + text);
  unique.add(key(text));
  const best = predict(text)[0];
  const ok = best.label === label;
  if (ok) hits++;
  else console.log("Miss:", text, "=>", best.label, "expected", label);
  if (best.score >= 0.4) {
    accepted++;
    if (ok) high++;
  }
}
console.log({
  training: training.length,
  correct: hits,
  total: rows.length,
  aboveThreshold: accepted,
  correctAboveThreshold: high,
});
assert(hits / rows.length >= 0.8, "Check the regression in intent routing");
