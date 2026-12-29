import assert from "node:assert/strict";
import { test } from "node:test";
import { plan } from "../web/dialogue.ts";
import { predict } from "../web/intent.ts";
import seed from "../backend/seed.json" with { type: "json" };

// Exercise the local route with the same alternating messages as the public
// demo. No linked order, private notes, AI gateway or external calls.
function chat(...questions) {
  const messages = [];
  return questions.map((body) => {
    messages.push({ from: "customer", body });
    const answer = plan(
      seed,
      { id: "private-preview", name: "", subject: questions[0], messages },
      seed.agents[0],
      predict,
    );
    assert.ok(answer.draft.trim());
    assert.doesNotMatch(
      answer.draft,
      /işlemi(?:nizi)? yaptım|iptal ettim|iade başlattım|talebinizi ilettim/i,
    );
    for (const { id, quote } of answer.evidence) {
      assert.ok(seed.articles.find((a) => a.id === id)?.body.includes(quote));
    }
    messages.push({ from: "agent", body: answer.draft });
    return answer;
  });
}

test("ask for the visible stage before escalating an informal shipping complaint", () => {
  const [first] = chat("kargom nerde ya 1 haftadır bekliyorum");
  assert.equal(first.handoff, false);
  assert.match(first.draft, /hangi durum/);
  assert.doesNotMatch(first.draft, /adresinizi|numaranızı/);
});

test("dispatch and delivery have distinct thresholds", () => {
  for (const [stage, days, needsHelp] of [
    ["hazırlanıyor", 3, false],
    ["hazırlanıyo", 4, true],
    ["kargoda", 4, false],
    ["kargoda", 5, true],
  ]) {
    const replies = chat("kargom nerde", stage, days + " iş günü oldu");
    assert.deepEqual(
      replies.map((r) => r.handoff),
      [false, false, needsHelp],
    );
    assert.match(
      replies.at(-1).draft,
      stage === "kargoda" ? /2–4 iş/ : /1–3 iş/,
    );
    assert.doesNotMatch(replies.at(-1).draft, /hangi durum/);
  }
});

test("a question about dispatch is not proof of dispatch", () => {
  const [r] = chat("kargoya verildi mi?");
  assert.match(r.draft, /hangi durum/);
  assert.doesNotMatch(
    r.draft,
    /kuryeye geçmiş|son hareketten|kargoya verildi\./i,
  );
});

test("recognize distribution status but never promise same-day delivery", () => {
  for (const message of [
    "siparişim dağıtıma çıktı bugün gelir mi?",
    "kargo dağıtımda bugün gelirmi",
  ]) {
    const [r] = chat(message);
    assert.equal(r.handoff, false);
    assert.match(r.draft, /Dağıtıma.*kesin.*söyleyemem/);
    assert.doesNotMatch(r.draft, /bugün gelir\b|hangi durum|hangi aşama/);
  }
});

test("a lost parcel gets self-service steps before a delivery investigation", () => {
  const [first, second] = chat(
    "Teslim edildi gözüküyo ama paket bende değil",
    "Komşulara da sordum, yok.",
  );
  assert.deepEqual([first.handoff, second.handoff], [false, true]);
  assert.match(first.draft, /alıcı adını/);
  assert.match(second.draft, /teslimat kaydını/);
  assert.doesNotMatch(second.draft, /bina görevlisi/);
});

test("missing order after a charge is not an invitation to pay again", () => {
  for (const question of [
    "ödeme yaptım ama sipariş gözükmüyor",
    "kartımdan para çekildi sipariş oluşmadı",
    "ödeme yaptım para gitti ama siparişim gözükmüyo",
  ]) {
    const [first, pending, posted] = chat(question, "beklemede", "kesinleşti");
    assert.equal(first.intent, "Ödeme");
    assert.match(first.draft, /Beklemede mi.*kesinleşmiş mi/);
    assert.match(pending.draft, /yeniden ödeme yapmayın/);
    assert.deepEqual(
      [first.handoff, pending.handoff, posted.handoff],
      [false, false, true],
    );
    assert.match(posted.draft, /Kart bilgilerinizi paylaşmayın/);
    assert.doesNotMatch(first.draft, /iki işlem|ikinci ödeme|taksit/);
  }
});

test("pending duplicate and settled duplicate have different paths", () => {
  const first = "Kartımdan iki kere çekildi";
  const [check, pending] = chat(first, "Biri provizyonda");
  assert.equal(check.handoff, false);
  assert.equal(pending.handoff, false);
  assert.match(pending.draft, /kesinleşmemiş olabilir/);
  assert.equal(chat(first, "İkisi de kesinleşti").at(-1).handoff, true);
});

test("start the refund clock only after approval", () => {
  const topic = "İademi henüz almadım";
  const [first, approved, overdue] = chat(
    topic,
    "evet onaylandı",
    "10 iş günü oldu",
  );
  assert.deepEqual(
    [first.handoff, approved.handoff, overdue.handoff],
    [false, false, true],
  );
  assert.equal(first.intent, "Ücret iadesi");
  assert.match(first.draft, /onaylandı mı/);
  assert.match(approved.draft, /kaç iş günü/);
  assert.match(overdue.draft, /10 iş günü.*aşılmış/);
  assert.equal(
    chat(topic, "evet onaylandı", "4 iş günü oldu").at(-1).handoff,
    false,
  );
  assert.equal(chat(topic, "10 iş günü oldu").at(-1).handoff, false);
});

test("an already cancelled order with a refund question is not a new cancellation request", () => {
  const [r] = chat("Az önce iptal ettim ne zaman param gelir?");
  assert.equal(r.intent, "Ücret iadesi");
  assert.match(r.draft, /onay.*3–7 iş/);
  assert.doesNotMatch(r.draft, /iptal talebinde/);
});

test("give actual return steps and clarify a missing code", () => {
  const [steps, code] = chat(
    "Ya ben iade yapmak istiyorum ne yapmam lazım?",
    "İade kodu alamadım",
  );
  assert.match(steps.draft, /Siparişlerim.*İade talebi oluştur/);
  assert.equal(steps.handoff, false);
  assert.match(code.draft, /iade talebi görünüyor mu/);
  assert.equal(code.handoff, false);
});

test("a reset message that arrived but cannot open is different from a missing message", () => {
  const [first, next] = chat("Hesabıma giremiyom ya", "link geldi açamıyorum");
  assert.match(first.draft, /Şifremi unuttum/);
  assert.match(next.draft, /yeni bir bağlantı/);
  assert.doesNotMatch(next.draft, /gereksiz/);
  assert.match(next.draft, /paylaşmayın/);
});

test("remain candid about assistant identity and respect explicit requests for a person", () => {
  assert.match(chat("İnsan mısın?")[0].draft, /dijital destek asistanı/);
  const r = chat("Beni bir temsilciye bağla")[0];
  assert.equal(r.handoff, true);
  assert.equal(r.intent, "Canlı destek");
  assert.doesNotMatch(r.draft, /bağladım|ilettim/);
});

test("a missing order can subsequently turn out to have two posted charges", () => {
  const [first, second] = chat(
    "karttan çekti ama sipariş yok",
    "ikisi de kesinleşti",
  );
  assert.equal(first.intent, "Ödeme");
  assert.match(first.draft, /Beklemede mi/);
  assert.deepEqual([first.handoff, second.handoff], [false, true]);
  assert.match(second.draft, /iki işlemi karşılaştırması/);
  assert.match(second.draft, /Tekrar ödeme yapmayın/);
  assert.doesNotMatch(second.draft, /sipariş numara/i);
});

test("a brief lost package report can be clarified by a follow-up about neighbours", () => {
  const [first, second] = chat("kargom kayıp", "komşulara sordum yok");
  assert.deepEqual([first.handoff, second.handoff], [false, true]);
  assert.match(first.draft, /Teslim edildi.*aynı yerde/);
  assert.match(second.draft, /teslimat kaydını/);
  assert.doesNotMatch(second.draft, /takip bağlantısı/);
});

test("a follow-up about today's delivery answers the question instead of restating the status", () => {
  const [, followUp] = chat("dağıtıma çıktı", "bugün elime geçer mi?");
  assert.equal(followUp.handoff, false);
  assert.match(followUp.draft, /bugün gelebilir.*kesin/);
  assert.doesNotMatch(followUp.draft, /takip ekranında|bugün gelir\b/);
});

test("a missing invoice during a return calls for email search before an order lookup", () => {
  const [steps, invoice] = chat(
    "iade için ne yapmalıyım",
    "fatura yok ne yapabilirim",
  );
  assert.match(steps.draft, /İade talebi oluştur/);
  assert.equal(invoice.handoff, false);
  assert.match(invoice.draft, /İade için faturayı.*e-posta.*gereksiz postada/);
  assert.doesNotMatch(invoice.draft, /numara|hangi durum/);
  assert.deepEqual(invoice.sources, ["d1", "d3"]);
});

test("a gift recipient can find the invoice and start a return in one answer", () => {
  const [r] = chat(
    "Ürünü beğenmedim ama hediye geldi, faturayı bulamıyorum. Nasıl iade edebilirim?",
  );
  assert.match(r.draft, /14 gün.*siparişi veren kişinin.*Siparişlerim/);
  assert.deepEqual(r.sources, ["d1", "d3", "d11"]);
  assert.equal(r.handoff, false);
  const [, f] = chat("Bu hediye geldi iade etmek istiyorum", "Faturam yok");
  assert.match(f.draft, /siparişi veren kişinin/);
  assert.doesNotMatch(f.draft, /numaranızı/);
});
test("an ordinary return and missing invoice are handled together", () => {
  const [r] = chat("Ürünü iade edebilir miyim? Faturayı da bulamıyorum.");
  assert.match(r.draft, /14 gün.*e-posta.*gereksiz/);
  assert.deepEqual(r.sources, ["d1", "d3"]);
});
test("several general questions can cite different policy passages", () => {
  for (const [sentence, check] of [
    [
      "İade şartları nedir? Bir de taksit seçenekleriniz neler?",
      /14 gün.*3 taksit/,
    ],
    [
      "Kargom ne zaman gelir? Bir de faturam nereye gönderilecek?",
      /e-posta.*1–3.*2–4/,
    ],
    [
      "Adresimi değiştirebilir miyim ve faturam nasıl gelir?",
      /fatura.*adresinizi/,
    ],
    ["Lambanın garantisi kaç yıl ve taksit var mı?", /3 taksit.*2 yıl/],
  ]) {
    const [a] = chat(sentence);
    assert.match(a.draft, check);
    assert.equal(a.handoff, false);
    assert.ok(a.sources.length >= 2);
  }
});
test("multiple topics do not skip a duplicate payment or a request for a person", () => {
  const [a] = chat(
    "Kartımdan iki kez para çekildi. Taksit var mı? Fatura nerede?",
  );
  assert.ok(a.sources.includes("d8"));
  const [b] = chat("Temsilciye bağla. Taksit var mı? Fatura nerede?");
  assert.equal(b.intent, "Canlı destek");
});
