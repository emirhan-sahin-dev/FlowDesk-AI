import { features } from "./features.ts";
import model from "./intent_model.json" with { type: "json" };

const ids = new Map(model.vocab.map((word, i) => [word, i]));
const weights = Int8Array.from(atob(model.encoded), (c) => c.charCodeAt(0));
// Relative class scores, not promises about the truth of an answer.
// Out-of-vocabulary tokens count toward the denominator to damp weak matches.
export function predict(query: string): { label: string; score: number }[] {
  const inputs = features(query.slice(0, 1500));
  const norm = Math.sqrt(
    [...inputs.values()].reduce((sum, x) => sum + x * x, 0),
  );
  const logits = new Float64Array(model.labels.length);
  let known = 0;
  for (const [feat, x] of inputs) {
    const i = ids.get(feat);
    if (i === undefined) continue;
    known += x * x;
    for (let j = 0; j < logits.length; j++)
      logits[j] += x * weights[i * logits.length + j] * model.scale;
  }
  if (!known) return [{ label: "Genel destek", score: 0 }];
  const inv = 1.1 / Math.sqrt(norm * norm * 0.55 + known * 0.45);
  const probs = logits.map((x) => Math.exp(x * inv));
  const total = probs.reduce((s, p) => s + p, 0);
  return model.labels
    .map((label, i) => ({ label, score: probs[i] / total }))
    .sort((a, b) => b.score - a.score);
}
