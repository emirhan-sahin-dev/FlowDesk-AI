import { test } from "node:test";
import assert from "node:assert/strict";
import { orderTurn } from "../web/trial-orders.ts";

test("only a selected example accepts a matching explicit confirmation", () => {
  assert.equal(orderTurn({}, "OR-103 için kod oluştur"), undefined);
  const sample = orderTurn({}, "Seç", 2).session;
  const pending = orderTurn(sample, "İade etmek istiyorum.").session;
  for (const question of [
    "evet ama bekle",
    "hayır",
    "iptal talebini oluştur",
    "lütfen",
    "vazgeçtim",
    "nasıl olacak",
    "şimdilik kalsın",
  ]) {
    assert.equal(orderTurn(pending, question)?.session.code, undefined);
  }
  const step = orderTurn(pending, "evet oluştur");
  assert.equal(step.session.code, "DEMO-I-103");
  assert.match(
    orderTurn(step.session, "Hangi kargoya vereceğim?").answer.draft,
    /sipariş detayında/,
  );
  assert.match(
    orderTurn(step.session, "Peki ya faturam?").answer.draft,
    /e-postanızda/,
  );
  assert.match(
    orderTurn(step.session, "Ne kadar zamanım kaldı?").answer.draft,
    /5 günü/,
  );
});

test("sample delivery status distinguishes dispatch from arrival and does not fabricate a tracking number", () => {
  const lamp = orderTurn({}, "Seç", 0).session;
  const shelf = orderTurn(lamp, "Seç", 1).session;
  assert.match(orderTurn(lamp, "Ne zaman gelir?").answer.draft, /1–3.*2–4/);
  assert.match(
    orderTurn(shelf, "Takip numaram ne?").answer.draft,
    /takip numarası yok/,
  );
  assert.equal(orderTurn(shelf, "NS-4721 siparişi nerede"), undefined);
});
