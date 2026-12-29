import assert from "node:assert/strict";
import { test } from "node:test";
import { quantify } from "../web/calculations.ts";
import seed from "../backend/seed.json" with { type: "json" };
const run = (bodies, state = seed) =>
  quantify(
    state,
    { messages: bodies.map((body) => ({ from: "customer", body })) },
    { draft: "unchanged" },
  );
test("money in Turkish uses kuruş and the threshold is strictly greater than", () => {
  for (const [value, expected] of [
    ["850 TL", /150 TL/],
    ["999,90 TL", /0,1 TL/],
    ["1000 TL", /tam sınırda/],
    ["1.000,01 TL", /karşılıyor/],
    ["1250 lira", /karşılıyor/],
  ]) {
    const reply = run(["Kargo ücreti nedir?", "peki ya " + value + "?"]);
    assert.match(reply.draft, expected);
    assert.deepEqual(reply.sources, ["d2"]);
  }
});
test("read current facts, avoid missing and ambiguous rules", () => {
  const changed = structuredClone(seed);
  const fee = changed.articles.find((a) => a.id === "d2");
  fee.body = "500 TL ve üzeri siparişlerde kargo ücretsizdir.";
  const inputs = ["Sepetim 500 TL. Kargo bedava mı?"];
  assert.match(run(inputs, changed).draft, /karşılıyor/);
  changed.articles.push({ ...fee, id: "another" });
  assert.equal(run(inputs, changed).draft, "unchanged");
  assert.equal(run(inputs, { articles: [] }).draft, "unchanged");
  assert.equal(
    run(["Kargo ücreti", "İade tutarı 200 TL"], seed).draft,
    "unchanged",
  );
});
test("elapsed return time is distinct from order placement, covers day 14", () => {
  assert.match(
    run(["9 gün önce teslim aldım, iade edebilir miyim?"]).draft,
    /5 gününüz/,
  );
  assert.match(
    run(["İade süresi nedir?", "Teslim alalı 14 gün oldu"]).draft,
    /sınırındasınız/,
  );
  assert.match(
    run(["Teslim alalı 17 gün oldu, geri verebilir miyim?"]).draft,
    /3 gün önce/,
  );
  assert.equal(
    run(["17 gün önce sipariş verdim, iade olur mu?"]).draft,
    "unchanged",
  );
});
