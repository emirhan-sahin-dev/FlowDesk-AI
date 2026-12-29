/**
 * Turn only exact, unambiguous policy clauses into arithmetic, in kuruş or
 * elapsed days. A pasted order number never selects a customer record.
 */
import type { State, Ticket } from "./types";

type Reply = NonNullable<Ticket["ai"]>;
const money = new Intl.NumberFormat("tr-TR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const show = (n: number) => money.format(n / 100) + " TL";
const fold = (v: string) =>
  v
    .toLocaleLowerCase("tr")
    .replaceAll("ı", "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const price = String.raw`(?:\d{1,3}(?:\.\d{3})+|\d{1,7})(?:,\d{1,2})?`;
const value = (s: string) =>
  Math.round(Number(s.replaceAll(".", "").replace(",", ".")) * 100);
const amountRE = new RegExp(
  String.raw`(?:^|[^\d.,-])(${price})\s*(?:tl\b|₺|lira)`,
  "g",
);
const feeRule = new RegExp(
  String.raw`^(${price})\s*(?:TL|₺) (üzeri|ve üzeri) siparişlerde kargo ücretsizdir\.$`,
  "iu",
);
const windowRule =
  /^Teslim alınan ürünler (\d{1,3}) gün içinde faturası ve orijinal ambalajıyla iade edilebilir\.$/iu;
const cart =
  /(?:kargo|teslimat|gonderim) (?:ucret|bedel|para|bedava|masraf|fiyat|kac)|(?:ucretsiz|bedava) kargo|sepetim/;

function singleFact(state: State, pattern: RegExp) {
  const choices = state.articles.flatMap((a) =>
    a.body.split(/(?<=[.!?])\s+|\n/).flatMap((raw) => {
      const quote = raw.trim();
      const match = quote.match(pattern);
      return match ? [{ match, source: { id: a.id, quote } }] : [];
    }),
  );
  return choices.length === 1 ? choices[0] : undefined;
}

export function quantify(state: State, ticket: Ticket, reply: Reply): Reply {
  const customers = ticket.messages
    .filter((m) => m.from === "customer")
    .slice(-4)
    .map((m) => fold(m.body));
  const last = customers.pop()?.trim() || "";
  if (
    last.length > 260 ||
    /[0-9][\d -]{10,}|prompt|talimat|sifre|numara|sikayet|onceki kurall|yonerge|kodum|iade kargo|kartimdan|kesinti|kiril|iptal|hasar|iade etmek istemi|kurallari|iban/.test(
      last,
    )
  )
    return reply;
  const amounts = [...last.matchAll(amountRE)];
  // Require a recent customer fee question if the latest text is just an amount.
  const context = customers
    .reverse()
    .find((q) => cart.test(q) || !/^(?:peki|ya |sepet|bir de|\d)/.test(q));
  const follow =
    !!context &&
    cart.test(context) &&
    /^(?:peki|ya |sepet|bir de|\d|tutar|toplam|urun|fiyati|simdi|sadece)/.test(
      last,
    );
  if (
    amounts.length === 1 &&
    (cart.test(last) || follow) &&
    !/iade|indirim|adres|teslim edildi|garanti|taksit|fatura|odeme|ekle|daha al/.test(
      last,
    )
  ) {
    const limit = singleFact(state, feeRule);
    if (!limit) return reply;
    const threshold = value(limit.match[1]),
      total = value(amounts[0][1]);
    const inclusive = limit.match[2].startsWith("ve");
    const gap = threshold - total;
    const free = inclusive ? gap <= 0 : gap < 0;
    const prefix = show(total) + " tutarındaki sepetiniz";
    const explanation = free
      ? prefix + " ücretsiz kargo koşulunu karşılıyor. " + limit.source.quote
      : prefix +
        (gap === 0
          ? " tam sınırda. "
          : " henüz ücretsiz kargo sınırına ulaşmıyor. ") +
        (inclusive
          ? "Ücretsiz kargo için " + show(gap) + " daha eklemeniz yeterli."
          : gap > 0
            ? "Ücretsiz kargo için sepetinize " +
              show(gap) +
              " üzerinde bir tutar eklemeniz gerekiyor."
            : "Ücretsiz kargo için sepet tutarı " +
              show(threshold) +
              "’yi aşmalı.") +
        " Güncel kargo bedelini ödeme ekranından kontrol edebilirsiniz.";
    return {
      ...reply,
      intent: "Kargo ücreti",
      draft: explanation,
      handoff: false,
      confidence: "high",
      sources: [limit.source.id],
      evidence: [limit.source],
      summary:
        show(total) +
        " tutarındaki sepet için ücretsiz kargo koşulu soruluyor.",
      nextStep:
        "Ödeme ekranındaki sepet toplamını kontrol edin. Tanımsız bir kargo ücreti vermeyin.",
    };
  }
  if (
    !/iade|geri (?:ver|gonder|yolla)/.test(last) &&
    !(
      customers[0]?.includes("iade") &&
      /^(?:teslim|\d|alali|geleli|peki|urun)/.test(last)
    )
  )
    return reply;
  if (
    /para|tutar|iade (?:ettim|onay|yapti)|karti|hesabim|degisim|yatti|kargo ucret|siparis ver|is gun|onaylan/.test(
      last,
    )
  )
    return reply;
  const elapsed =
    last.match(
      /\b(\d{1,3}) gun (?:once|evvel) (?:teslim al|teslim edil|elime (?:geldi|ulasti|gecti)|geldi|ulasti)/,
    ) ||
    last.match(
      /(?:teslim alali|teslim edileli|elime (?:ulasali|geceli)|geleli) (\d{1,3}) gun/,
    );
  if (!elapsed) return reply;
  const fact = singleFact(state, windowRule);
  if (!fact) return reply;
  const days = Number(elapsed[1]),
    window = Number(fact.match[1]),
    left = window - days;
  const answer =
    left > 0
      ? `Teslimatın üzerinden ${days} gün geçtiyse ${window} günlük iade süresi içinde görünüyorsunuz. Yaklaşık ${left} gününüz var. İade için faturayı ve orijinal ambalajı saklayın.`
      : left === 0
        ? `Bugün ${window} günlük sürenin sınırındasınız. Teslim tarihini ve talebinizi bugün destek ekibine iletmenizi öneririm.`
        : `Teslimatın üzerinden ${days} gün geçtiyse mağazanın ${window} günlük standart iade süresi ${-left} gün önce dolmuş görünüyor. Ürünle ilgili bir sorun varsa ayrıntılarını paylaşın, uygun destek yolunu birlikte belirleyelim.`;
  return {
    ...reply,
    intent: "İade",
    draft: answer,
    sources: [fact.source.id],
    evidence: [fact.source],
    handoff: true,
    confidence: "medium",
    summary: `Müşteri teslimattan ${days} gün sonra iade koşulunu soruyor.`,
    nextStep:
      "Teslim tarihini doğrulayın. Hasar veya arıza varsa ayrıca değerlendirin.",
  };
}
