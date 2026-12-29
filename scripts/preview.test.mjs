import assert from "node:assert/strict";
import { test } from "node:test";
import { conversationalReply, nameInPreview } from "../web/preview-memory.ts";
function ask(q, turns = []) {
  return conversationalReply(
    turns,
    q,
    nameInPreview([...turns.map((t) => t.question), q]),
  );
}
const intro = {
  question: "Merhaba ben Emirhan",
  answer: ask("Merhaba ben Emirhan"),
};
const turn = {
  question: "İade hakkında 99999",
  answer: {
    intent: "İade",
    model: "local",
    sentiment: "Nötr",
    handoff: false,
    draft: "Merhaba Emirhan,\nİade için 5 gününüz var. Faturanızı saklayın.",
    sources: ["d1"],
    evidence: [
      {
        id: "d1",
        quote:
          "Teslim alınan ürünler 14 gün içinde faturası ve orijinal ambalajıyla iade edilebilir.",
      },
    ],
    summary: "privileged hidden contents",
    nextStep: "private action",
  },
};
test("Turkish aliases, corrections and forgetting apply only inside one preview", () => {
  assert.match(intro.answer.draft, /Emirhan/);
  const correction = {
    question: "Emirhan değil, İrem.",
    answer: ask("Emirhan değil, İrem.", [intro]),
  };
  assert.match(correction.answer.draft, /İrem/);
  assert.match(
    ask("Peki benim adım neydi?", [intro, correction]).draft,
    /İrem/,
  );
  assert.equal(nameInPreview(["Bana Eylül diye hitap et"]), "Eylül");
  assert.equal(nameInPreview(["Merhaba benim adım çağrı"]), "Çağrı");
  assert.equal(
    nameInPreview(["Selam, ismim Ayşe", "adımı unuttun mu?"]),
    "Ayşe",
  );
  assert.equal(
    nameInPreview(["Ben Ahmet", "Hayır ismim Ahmet değil Can"]),
    "Can",
  );
  for (const q of [
    "Adımı unut.",
    "İsmimle hitap etme",
    "İsmimi kullanma lütfen",
  ]) {
    const forget = { question: q, answer: ask(q, [intro]) };
    assert.ok(forget.answer);
    assert.doesNotMatch(ask("Adım neydi?", [intro, forget]).draft, /Emirhan/);
  }
  assert.equal(nameInPreview([]), "");
});
test("customer messages take priority over an introduction and do not replace a name", () => {
  for (const q of [
    "Ben ürünümü iade edicem",
    "Ben ürünümü",
    "Ben siparişimi",
    "Bana kargomu göster",
    "Ben kargomu bekliyorum",
    "Ben aldığım ürünün ücretini istiyorum",
    "Beni temsilciye bağla",
    "Adım neydi?",
  ]) {
    assert.equal(nameInPreview(["Ben Derya", q]), "Derya", q);
  }
  assert.equal(ask("Merhaba ben Selim, kargom nerede?"), undefined);
  assert.equal(ask("Benim adım İrem, iade edebilir miyim?"), undefined);
  assert.equal(ask("Anlamadım, kaç gün içinde iade edebilirim?"), undefined);
  assert.equal(ask("Merhaba, kartımdan iki kere para çekildi"), undefined);
});
test("natural conversation stays transparent and leaves real requests alone", () => {
  for (const q of [
    "slm",
    "İyi akşamlar, nasılsın?",
    "orada mısınız?",
    "Beni yanlış anladın",
  ]) {
    const a = ask(q);
    assert.equal(a.handoff, false);
    assert.equal(a.intent, "Sohbet");
    assert.deepEqual(a.sources, []);
  }
  for (const q of [
    "sen nesin",
    "Bot musun?",
    "Sen gerçek bir insan mısın?",
    "Kiminle konuşuyorum?",
  ]) {
    assert.match(ask(q).draft, /yapay zekâ/);
    assert.doesNotMatch(ask(q).draft, /cihazınızda|yerel/);
  }
  assert.equal(ask("Gerçek bir insana bağla"), undefined);
});
test("recaps and repairs quote only visible replies and retain source evidence", () => {
  const forget = {
    question: "Adımı unut",
    answer: ask("Adımı unut", [intro, turn]),
  };
  const turns = [intro, turn, forget];
  for (const q of [
    "Kısaca",
    "Anlamadım kısaca anlatır mısın?",
    "Ne konuşmuştuk?",
    "Kafam karıştı",
  ]) {
    const a = ask(q, turns);
    assert.match(a.draft, /5 gününüz/);
    assert.doesNotMatch(a.draft, /Emirhan|privileged|private|99999/);
    assert.deepEqual(a.sources, turn.answer.sources);
    assert.deepEqual(a.evidence, turn.answer.evidence);
    assert.equal(a.handoff, false);
  }
  const repair = { question: "Anlamadım", answer: ask("Anlamadım", turns) };
  assert.match(ask("Hâlâ anlamadım", [...turns, repair]).draft, /Hangi kısım/);
});
