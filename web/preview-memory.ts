// Only the isolated #try view can opt in to conversational names or recaps.
// Nothing here changes a customer profile, looks up an order or stores chat.
import type { Ticket } from "./types";
type Answer = NonNullable<Ticket["ai"]>;
type Turn = { question: string; answer: Answer };
const normal = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replaceAll("ı", "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function nameInPreview(questions: string[]) {
  let name = "";
  for (const raw of questions) {
    if (
      /\b(adimi unut|ismimi unut|adimi kullanma|isimle hitap etme)/.test(
        normal(raw),
      )
    ) {
      name = "";
      continue;
    }
    const match = raw
      .trim()
      .match(
        /^(?:(?:merhaba|selam|selamlar|hey|iyi günler)[\s,!]+)?(?:(?:benim )?ad[ıi]m|(?:benim )?ismim|ben|bana)\s+([\p{L}]{2,24})(?=$|[.,!\s])/iu,
      );
    if (
      !match ||
      /^(de|bir|bu|ne|nedir|kim|kimim|yok|ben|degil|urunu|paket|siparis|urun|yanlis|odeme|kargo|size|sen|sana|adres|gecen|bugun|dun|sadece|beni|yardim|iade|iptal|muster|sifre|daha|tekrar|hic|da|ayni|bunu|almadim|geldi|gonder|ulas|bilgi|lutfen|kendi|gercek|insan|kredi|kart|nasil|satin|nasil|yeni|yine|artik|teslim|bilmiy|unuttum|aldim|belki)$/.test(
        normal(match[1]),
      )
    )
      continue;
    if (/^bana\s/i.test(raw) && !/(?: diye | de$| diyebilirsin)/i.test(raw))
      continue;
    if (
      /\bben\s/i.test(raw) &&
      !/^[A-ZÇŞİÜÖĞ]/u.test(match[1]) &&
      raw.trim().split(/\s+/).length > 3
    )
      continue;
    name =
      match[1][0].toLocaleUpperCase("tr") +
      match[1].slice(1).toLocaleLowerCase("tr");
  }
  return name;
}
export function conversationalReply(
  turns: Turn[],
  question: string,
  name: string,
): Answer | undefined {
  const q = normal(question);
  const reply = (draft: string): Answer => ({
    draft,
    model: "local",
    intent: "Sohbet",
    sentiment: "Nötr",
    handoff: false,
    sources: [],
  });
  if (
    /^(?:benim )?(?:adim|ismim) (?:ne|nedir|neydi|aklinda mi)$|^beni hatirliyor musun$/.test(
      q,
    )
  )
    return reply(
      name
        ? `Bu sohbette kendinizi ${name} olarak tanıttınız.`
        : "Henüz bana bir isim söylemediniz. Size nasıl hitap edeyim?",
    );
  if (/^(?:lutfen )?(?:adimi|ismimi) (?:unut|kullanma)$/.test(q))
    return reply("Tabii, bundan sonra size isminizle hitap etmeyeceğim.");
  if (
    /^(?:peki )?(?:sen )?(?:ne ise yariyorsun|seni kim (?:gelistirdi|yapti|tasarladi)|nasil bir asistansin|yapay zeka misin|nesin|kimsin|nasil calisiyorsun|ne yapabiliyorsun|hangi model(?:sin)?|neler yapabilirsin|chatgpt misin|senin adin ne)$/.test(
      q,
    )
  )
    return reply(
      "Ben FlowDesk AI’ın mağaza destek asistanıyım. Emirhan Şahin’in bu demosunda mesajınızın konusunu cihazınızda belirliyor, ilgili mağaza belgelerinden yanıt hazırlıyorum. Kargo, iade veya ödeme hakkında soru sorabilirsiniz. Gerçek siparişlerde işlem yapamam.",
    );
  if (
    /^(?:peki )?(?:bana )?(?:bu )?(?:gorusmeyi |konusmayi |sohbeti |simdiye kadar |kisa |kisaca )?(?:ne konustuk|ozetle|ozetler misin|ne konusmustuk|neler konustuk|son durum ne|ne sormustum|ne konusuyoruz)$/.test(
      q,
    )
  ) {
    const items = turns.filter(
      (t) =>
        !["Teşekkür", "Sohbet", "Selamlama", "Genel destek"].includes(
          t.answer.intent,
        ) && t.answer.summary,
    );
    if (!items.length)
      return reply(
        "Henüz bir destek konusuna girmedik. İsterseniz bir sipariş sorusuyla başlayalım.",
      );
    const topics = [
      ...new Set(items.map((t) => t.answer.intent.toLocaleLowerCase("tr"))),
    ].slice(-3);
    const last = items.at(-1)!.answer;
    const highlights = last.draft
      .replace(/^Merhaba[^\n]*\n/, "")
      .split(/(?<=[.!?])\s+/)
      .slice(0, 2)
      .join(" ");
    const subject =
      topics.length === 1
        ? topics[0] + " konusunu"
        : topics.slice(0, -1).join(", ") +
          " ve " +
          topics.at(-1) +
          " konularını";
    return {
      ...reply("Bu sohbette " + subject + " ele aldık. " + highlights),
      sources: last.sources,
      evidence: last.evidence,
    };
  }
  if (
    name &&
    (/^(?:merhaba |selam )?(?:ben(?:im adim)? |adim |ismim )\w+$/.test(q) ||
      /^bana \w+ (?:de|diyebilirsin)$/.test(q))
  )
    return reply(`Memnun oldum ${name}. Bugün size nasıl yardımcı olabilirim?`);
}
