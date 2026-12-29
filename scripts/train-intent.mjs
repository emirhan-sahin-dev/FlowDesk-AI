// Node 24, no network, no random state. Fit L2-regularised multinomial
// logistic regression with full-batch gradient descent. No customer data.
import { readFileSync, writeFileSync } from "node:fs";
import { features } from "../web/features.ts";
const source = new URL("../model/train.tsv", import.meta.url);
const output = new URL("../web/intent_model.json", import.meta.url);
const labels = [],
  rows = [],
  freq = new Map();
for (const line of readFileSync(source, "utf8").trim().split(/\r?\n/)) {
  const [label, parts] = line.split("\t");
  const y = labels.push(label) - 1;
  for (const phrase of parts.split("|")) {
    const x = features(phrase);
    for (const key of x.keys()) freq.set(key, (freq.get(key) || 0) + 1);
    rows.push({ x, y });
  }
}
const vocab = [...freq.keys()].sort();
const ids = new Map(vocab.map((v, i) => [v, i]));
const dim = labels.length,
  weights = new Float64Array(vocab.length * dim);
const data = rows.map(({ x, y }) => {
  const norm = Math.hypot(...x.values()) || 1;
  return {
    y,
    values: [...x].map(([key, val]) => [ids.get(key) * dim, val / norm]),
  };
});
const delta = new Float64Array(weights.length),
  logits = new Float64Array(dim);
for (let epoch = 0; epoch < 160; epoch++) {
  delta.fill(0);
  for (const { values, y } of data) {
    logits.fill(0);
    for (const [k, x] of values)
      for (let j = 0; j < dim; j++) logits[j] += weights[k + j] * x;
    let sum = 0;
    for (let j = 0; j < dim; j++) {
      logits[j] = Math.exp(logits[j]);
      sum += logits[j];
    }
    for (let j = 0; j < dim; j++)
      logits[j] = (j === y ? 1 : 0) - logits[j] / sum;
    for (const [k, x] of values)
      for (let j = 0; j < dim; j++) delta[k + j] += logits[j] * x;
  }
  for (let i = 0; i < weights.length; i++)
    weights[i] += 0.62 * (delta[i] - 0.026 * weights[i]);
}
const scale = Math.ceil(Math.max(...weights.map(Math.abs)) * 1000) / 1000 / 127;
const encoded = Buffer.from(
  Int8Array.from(weights, (w) => Math.round(w / scale)),
).toString("base64");
const dataOut = JSON.stringify({ labels, vocab, scale, encoded }) + "\n";
if (process.argv.includes("--check")) {
  if (dataOut !== readFileSync(output, "utf8"))
    throw Error(
      "Update model weights by running node scripts/train-intent.mjs",
    );
} else writeFileSync(output, dataOut);
console.log({
  examples: data.length,
  classes: dim,
  features: vocab.length,
  bytes: Buffer.byteLength(dataOut),
});
