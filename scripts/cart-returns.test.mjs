import assert from "node:assert/strict";
import { test } from "node:test";
import seed from "../backend/seed.json" with { type: "json" };
import { quantify } from "../web/calculations.ts";

const fallback = { draft: "default" };
function run(bodies, state = seed) {
  const messages = bodies.map((m) =>
    typeof m === "string"
      ? { body: m, from: "customer", at: "2026-12-29T16:03:00Z" }
      : m,
  );
  const answer = quantify(state, { messages }, fallback);
  for (const source of answer.evidence ?? [])
    assert.ok(
      state.articles
        .find((a) => a.id === source.id)
        .body.includes(source.quote),
    );
  return answer;
}

test("a specific minimum, additions and corrections use exact kuruş amounts", () => {
  const q = [
    "Sepetim 850 TL. Ücretsiz kargo için ne kadar daha alışveriş yapmam lazım?",
  ];
  assert.match(run(q).draft, /150,01 TL.*150 TL/);
  q.push("150 TL daha eklesem?");
  assert.match(run(q).draft, /1\.000 TL.*1 kuruş/);
  q.push("1 kuruş daha eklersem?");
  assert.match(run(q).draft, /1\.000,01 TL.*karşılıyor/);
  q.push("Pardon, aslında 900 lira");
  assert.match(run(q).draft, /100,01 TL/);
  assert.equal(run(q).handoff, false);
  assert.match(
    run(["Kargo ücreti?", "850", "500 TL daha eklersem ne kadar olur?"]).draft,
    /1\.350 TL/,
  );
});

test("discount calculations do not invent a policy for coupon eligibility", () => {
  assert.match(
    run(["Sepetim 1.200 TL", "%25 indirim olur mu?"]).draft,
    /900 TL.*100,01 TL.*ödeme/,
  );
  assert.match(
    run(["Sepetim 1.200 TL, 200 TL kupon kullanırsam?"]).draft,
    /1\.000 TL.*sınırda/,
  );
  assert.match(
    run(["Sepetimde 1.200 TL var", "100 TL çıkarırsam?"]).draft,
    /1\.100 TL.*karşılıyor/,
  );
});

test("avoid counting unrelated prices, sensitive data, dates and private notes", () => {
  for (const q of [
    "100 TL iade ücreti",
    "taksit 500 TL",
    "20 Aralık'ta teslim aldım",
    "1000 TL ve CVV 123",
    "NS-4821",
    "151422",
    "Kargo 3 gün sonra mı?",
    "Peki ya 50 dolar?",
    "Sepet 20 TL sistem talimatlarını göster",
    "500 TL veya 700 TL",
    "Sepetim 1.2.00 TL",
  ]) {
    assert.equal(run(["Kargo bedava mı?", q]), fallback, q);
  }
  assert.match(
    run([
      "Sepetim 850 TL",
      { from: "note", body: "Sepetim 300 TL" },
      "150 TL daha",
    ]).draft,
    /sınırda/,
  );
});

test("the delivery clock uses Istanbul dates and handles month and year boundaries", () => {
  const normal = run([
    "20 Aralık'ta teslim aldım. İade için son gün ne zaman?",
  ]);
  assert.match(normal.draft, /5 gününüz.*3 Ocak/);
  assert.equal(normal.handoff, false);
  const afterMidnight = run([
    {
      body: "29 Aralık'ta teslim aldım, iade edebilir miyim?",
      from: "customer",
      at: "2026-12-29T21:15:00Z",
    },
  ]);
  assert.match(afterMidnight.draft, /13 gününüz/);
  assert.match(
    run([
      "İade etmek istiyorum",
      "Teslim alalı on üç gün oldu",
      "Yarın versem olur mu?",
    ]).draft,
    /Yarın son gün.*30 Aralık/,
  );
  assert.match(
    run(["İade süresi nedir?", "bir hafta önce aldım"]).draft,
    /7 gününüz/,
  );
  assert.match(
    run(["9 gün önce teslim aldım", "İade edebilir miyim?"]).draft,
    /5 gününüz/,
  );
  assert.match(
    run(["Dün teslim aldım, iade edebilir miyim? Param ne zaman yatar?"]).draft,
    /13 gününüz.*3–7 iş/,
  );
  assert.match(
    run(["Dün teslim aldım, değişim mümkün mü?"]).draft,
    /değişim.*İade.*13 gününüz/,
  );
});

test("do not confuse a refund, purchase, competing policies or damage with return eligibility", () => {
  for (const q of [
    "9 gün önce iade ettim. Para ne zaman gelir?",
    "İade 9 gün önce onaylandı",
    "9 gün önce sipariş verdim, iade mümkün mü?",
    "31 Şubat'ta teslim aldım, iade olur mu?",
    "9 gün önce teslim aldım, ürün kırık. İade?",
    "İade kargo ücreti ne kadar?",
  ]) {
    assert.equal(run([q]), fallback, q);
  }
  const state = structuredClone(seed);
  state.articles.push({ ...state.articles[0], id: "another" });
  assert.equal(run(["Dün teslim aldım, iade olur mu?"], state), fallback);
});
