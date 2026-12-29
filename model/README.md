# Turkish support intent model

The public, downloadable demo runs a small text classifier in the browser. It ranks 19 possible intents. A separate dialogue policy checks for negation, active topics, evidence, protected actions and order ownership. The classifier does not generate free-form text.

## Reproduce the model

Use Node.js 24 in the repository root. Training and testing here use the standard library.

```sh
node scripts/train-intent.mjs
node scripts/train-intent.mjs --check
node scripts/evaluate-intent.mjs
node --test scripts/*.test.mjs
```

The training file contains 333 handcrafted Turkish utterances. Each line has a label, one tab and a pipe-separated list of examples. The evaluation file has three additional messages per label. Both sets use fictional examples. The evaluation script rejects duplicates after feature extraction.

- The tokenizer folds Turkish case and accents, then emits character sequences of length three to five, word prefixes and whole words.
- The trainer fits an L2-regularized multinomial logistic regression on normalized sparse features. It exports the vocabulary and signed eight-bit weights as JSON for offline inference.
- The browser calculates a relative score for each label. The dialogue planner combines these scores with explicit cues. A short follow-up can inherit the previous customer topic. Internal notes do not contribute to this history.
- The planner retrieves passages from the current workspace. The UI checks that each quoted span occurs in its source. Two narrow calculators use the active shipping threshold and return window only when the corresponding rule is unambiguous.
- Confidence labels summarize the quality of the evidence and whether clarification is required. They are qualitative indicators.

## Evaluation and limits

On the 57 hand-written evaluation questions the standalone classifier ranked the expected intent first for **50 of 57**. Seven examples were misclassified, including a misspelled address change and a color question that resembled a stock inquiry. The set is small and written for this project. This measures topic selection only. It does not establish response accuracy on real customer traffic.

Try asking “Kargo ücreti nedir?” and then “Sepetim 850 TL.” Compare the response with “Peki ya 1.200 TL?” In a new conversation ask “9 gün önce teslim aldım, iade edebilir miyim?” The seeded shop's 14-day policy leaves about five days. Change or delete that policy to exercise the fallback.

The desktop service also supports an optional OpenAI provider and semantic re-ranking. Its Python fallback and the browser planner are separate implementations. No paid API key is included in the public demo.
