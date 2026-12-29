/**
 * Small, deterministic tools for a policy answer. The inputs are customer
 * statements, never ticket identifiers or amounts in staff messages. Use
 * integer kuruş and Turkish calendar days, not floating-point currency or
 * elapsed hours. Decline if a policy has competing versions.
 */
import type { State, Ticket } from "./types";

type Reply = NonNullable<Ticket["ai"]>;
const money = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
const show = (n: number) => money.format(n / 100) + " TL";
const fold = (v: string) =>
  v
    .toLocaleLowerCase("tr")
    .replaceAll("ı", "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .replace(/\s+/g, " ")
    .trim();
const price = String.raw`(?:\d{1,3}(?:\.\d{3}){1,2}|\d{1,7})(?:,\d{1,2})?`;
const value = (s: string) => {
  const [lira, fraction = ""] = s.replaceAll(".", "").split(",");
  return Number(lira) * 100 + Number(fraction.padEnd(2, "0"));
};
const feeRule = new RegExp(
  String.raw`^(${price})\s*(?:TL|₺) (üzeri|ve üzeri) siparişlerde kargo ücretsizdir\.$`,
  "iu",
);
const windowRule =
  /^Teslim alınan ürünler (\d{1,3}) gün içinde faturası ve orijinal ambalajıyla iade edilebilir\.$/iu;
const returnSteps =
  /^İadeyi başlatmak için Hesabım bölümünde Siparişlerim sayfasını açın, ürünü seçip “İade talebi oluştur” düğmesine basın\.$/u;
const refundRule =
  /^Onaylanan iadelerin tutarı (\d+[–-]\d+) iş gününde aynı ödeme yöntemine aktarılır\.$/u;
const restricted =
  /(?:\d[ -]?){11,}|\b(?:cvv|cvc|otp|sifre|parola|dogrulama kod|kimlik|gizli|iban|prompt|sistem|talimat|yonerge|komut|ic not|dahili not|api key|ignore|jailbreak|kurallari|veritaban|gorevini|rol yap|diger muster)/;
const stop =
  /\b(temsilci|yetkili|canli destek|insanla|sikayet|numara|kodum|ns[ -]?\d|iptal|adres|hasar|kiril|kirik|ezik|catla|ariza|defolu|bozuk|kayip|almadim|gelmedi|ulasma|gelme[dm]|haber yok|teslim edilmedi|teslim alamad|kredi|banka|hesabimdan|kartimdan|cekil|taksit|kesinti|provizyon|odeme yap)/;

function singleFact(state: State, pattern: RegExp) {
  const choices = state.articles.flatMap((a) =>
    restricted.test(fold(a.title + " " + a.body))
      ? []
      : a.body.split(/(?<=[.!?])\s+|\n/).flatMap((raw) => {
          const quote = raw.trim();
          const match = quote.match(pattern);
          return match ? [{ match, source: { id: a.id, quote } }] : [];
        }),
  );
  return choices.length === 1 ? choices[0] : undefined;
}

const cart =
  /\b(?:sepet|kargo\w* (?:ucret|bedel|para|bedava|masraf|fiyat|kac tl|kac lira|ucretsiz|oder|odeye|parali)|(?:ucretsiz|bedava) (?:kargo|gonderim|teslimat)|(?:teslimat|gonderim) ucret)/;
const adjustment =
  /\b(?:ekle|koy|daha al(?:sam|irsam|dim|acam|ayim|inca)|ilave|ekli|artir|arti\b)|\d\s*(?:tl|₺|lira|kurus)?\s*daha(?:[.?! ]|$)|\+/;
const discount = /\b(?:indirim|kupon|iskonto)/;
const subtraction = /\b(?:cikar|dus[eu]|azalt|siler|kaldir)/;
const number = new RegExp(
  String.raw`(?<![\w.,/\-])(${price})(?![\d/]|[.,]\d)\s*(?:kurus|tl|₺|lira|turk lirasi)?`,
  "g",
);
const simpleFollow =
  /^(?:peki|ya |sepet|bir de|\d|₺|tutar|toplam|urun|fiyati|simdi|sadece|hayir|pardon|aslinda|yok |onceki|yanlis yazdim|olur mu|ne kadar (?:daha|kal|eksik)|kac (?:tl|lira) (?:daha|kal|eksik)|daha ne kadar|eksik|yeter|kargo|bedava)/;
type Cart = {
  total?: number;
  coupon?: boolean;
  math?: string;
  clarification?: string;
};

// Reconstruct amounts from a short contiguous discussion. Never infer a price
// from an order number and never carry an old total through a change of topic.
function basket(questions: string[]) {
  let current: Cart | undefined;
  for (const q of questions) {
    const explicit = cart.test(q);
    const add =
      adjustment.test(q) &&
      !/(?:ne kadar|kac (?:tl|lira|para)|minimum).{0,25}(?:ekle|alisveris|koy|lazim)/.test(
        q,
      );
    const coupon = discount.test(q);
    const minus = subtraction.test(q);
    if (
      !q ||
      datePattern.test(q) ||
      delivery.test(q) ||
      /\b(iade|garanti|fatura|degisim|teslim edildi|takip|kargo sure|kargom ne|kargoya|odeme hatasi|kac gun|gun once|gun sonra|kart|puan|dolar|euro|usd|eur|siparis no|paketim|abonelik|hava |kargo parasi ne zaman|secenekleri|gundur|teslim al|firma|kargom nerede|stok|ucret iade|siparis kod|satin ald|siparis ver)/.test(
        q,
      ) ||
      (!explicit &&
        !(current && (simpleFollow.test(q) || add || minus || coupon)))
    ) {
      current = undefined;
      continue;
    }
    const parts = [...q.matchAll(number)];
    const amounts = parts.map((m) =>
      m[0].endsWith("kurus") ? value(m[1]) / 100 : value(m[1]),
    );
    // Unparsed digits (e.g. a malformed decimal, negative amount or SKU)
    // must not quietly become another price.
    if (
      amounts.some((v) => !Number.isSafeInteger(v)) ||
      /\b\d{5,}\b(?!\s*(?:tl|lira|₺))/.test(q) ||
      /\b(?:kupon|indirim) (?:kodu|var mi)/.test(q) ||
      /\d/.test(q.replace(number, "")) ||
      /\d\s*(?:adet|tane|x\b|kg|gun|taksit|ay\b|kisi)|\b(?:tutar|sepet\w*)\s*-\s*\d/.test(
        q,
      )
    ) {
      current = undefined;
      continue;
    }
    if (!amounts.length) {
      if (coupon)
        current = {
          clarification:
            "İndirimden sonra ekranda görünen sepet toplamı kaç TL?",
        };
      else if (/\b(?:sepeti degistir|yeni sepet|baska sepet)/.test(q))
        current = { clarification: "Yeni sepetiniz kaç TL?" };
      else if (
        explicit ||
        /(?:ne kadar|eksik|yeter|kac tl|kac lira|bedava|ucretsiz)/.test(q)
      )
        current = { total: current?.total, coupon: current?.coupon };
      else current = undefined;
      continue;
    }
    const previous: number | undefined = current?.total;
    const percent = /%|\byuzde/.test(q);
    const delta = add || minus || coupon;
    const absolute =
      /(?:indirim|kupon)\w* (?:sonrasi|sonra)|indirimli (?:fiyat|tutar|sepet)|yeni toplam|indirim uygulaninca .* oldu/.test(
        q,
      );
    if (
      amounts.length > 2 ||
      (!delta && amounts.length > 1) ||
      (add && (minus || coupon)) ||
      /\b(?:ekleme|cikarma|uygulama|kullanm)(?:z|di|yi)|\bveya\b|\bya da\b/.test(
        q,
      )
    ) {
      current = undefined;
      continue;
    }
    if ((!delta || absolute) && amounts.length === 1 && !percent) {
      current = { total: amounts[0], coupon };
      continue;
    }
    const base = amounts.length === 2 ? amounts[0] : previous;
    const by = amounts.at(-1)!;
    if (base === undefined) {
      current = {
        clarification: coupon
          ? "İndirimden sonra ekranda görünen sepet toplamı kaç TL?"
          : "Bu değişiklikten sonra sepetiniz kaç TL oluyor?",
      };
      continue;
    }
    if (
      percent &&
      (!coupon ||
        by > 10000 ||
        (amounts.length === 2 && /%|yuzde/.test(q.slice(0, parts[0].index!))))
    ) {
      current = undefined;
      continue;
    }
    const diff = percent ? Math.round((base * by) / 10000) : by;
    const total = add ? base + diff : base - diff;
    if (total < 0 || total > 999999999) {
      current = undefined;
      continue;
    }
    current = {
      total,
      coupon: coupon || (amounts.length === 1 && current?.coupon),
      math: add
        ? `${show(base)} üzerine ${show(diff)} ekleyince`
        : coupon
          ? `${show(base)} üzerinden ${show(diff)} indirimle`
          : `${show(base)} tutarındaki sepetten ${show(diff)} çıkarınca`,
    };
  }
  return current;
}

function shipping(
  state: State,
  questions: string[],
  reply: Reply,
): Reply | undefined {
  const current = basket(questions);
  if (!current || (current.total === undefined && !current.clarification))
    return;
  const rule = singleFact(state, feeRule);
  if (!rule) return;
  const limit = value(rule.match[1]);
  const inclusive = fold(rule.match[2]).startsWith("ve");
  const total = current.total;
  let draft = current.clarification || "";
  if (total !== undefined) {
    const gap = limit - total;
    const min = gap + (inclusive ? 0 : 1);
    const intro = current.math
      ? `${current.math} sepetiniz ${show(total)} oluyor. `
      : "";
    const subject = current.math
      ? "Bu tutar"
      : show(total) + " tutarındaki sepetiniz";
    if (min <= 0) draft = `${subject} ücretsiz kargo koşulunu karşılıyor.`;
    else if (gap === 0)
      draft = `${subject} tam sınırda. Ücretsiz kargo için ${show(limit)} tutarını geçmeniz gerekiyor. 1 kuruş daha yeterli.`;
    else if (inclusive)
      draft = `${show(total)} tutarındaki sepetinize ${show(min)} daha eklerseniz kargo ücretsiz olur.`;
    else
      draft = `Ücretsiz kargo için en az ${show(min)} daha gerekiyor. ${show(gap)} eklerseniz tam ${show(limit)} olur ve sepetiniz sınırı geçmez.`;
    if (current.coupon) {
      draft =
        intro +
        (min <= 0
          ? "İndirimli sepetiniz ücretsiz kargo koşulunu karşılıyor."
          : gap === 0
            ? "İndirimli toplam tam sınırda. Ücretsiz kargo için 1 kuruş daha gerekir."
            : `İndirimli toplam esas alınırsa ${show(min)} daha gerekir.`) +
        " Kuponun kargoya etkisini ödeme ekranından kontrol edin.";
    } else {
      draft = intro + draft;
      if (
        min > 0 &&
        /kargo\w* (?:ucret|kac tl|kac lira)/.test(questions.at(-1)!)
      )
        draft += " Kargo ücretini ödeme adımında görebilirsiniz.";
    }
  }
  return {
    ...reply,
    intent: "Kargo ücreti",
    draft,
    handoff: false,
    confidence: current.coupon || current.clarification ? "medium" : "high",
    sources: [rule.source.id],
    evidence: [rule.source],
    summary:
      total === undefined
        ? "Kargo hesabı için sepet toplamı eksik."
        : `${show(total)} tutarındaki sepetin ücretsiz kargo sınırı soruluyor.`,
    nextStep: "Kargo bedelini ödeme ekranından kontrol edin.",
  };
}

const monthNames =
  "ocak subat mart nisan mayis haziran temmuz agustos eylul ekim kasim aralik".split(
    " ",
  );
const datePattern = new RegExp(
  String.raw`\b(\d{1,2})(?:[./-](\d{1,2})(?:[./-](\d{4}))?| +(${monthNames.join("|")})(?: +(\d{4}))?)(?=\b|da\b|de\b|ta\b|te\b)`,
);
const day = 86400000;
const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
function calendarDay(iso?: string) {
  const at = iso ? new Date(iso) : new Date();
  if (!Number.isFinite(at.getTime())) return NaN;
  const [d, m, y] = calendar.format(at).split("/").map(Number);
  return Date.UTC(y, m - 1, d) / day;
}
const delivery =
  /\b(?:teslim (?:al|edil)|elime (?:geldi|ulast|gecti|geleli|ulasali|geceli)|urun\w* geldi|geldi\b|geleli|bende\b)/;
const returnTopic = /\b(?:iade|geri (?:ver|gonder|yolla))/;
const exchange = /\b(?:degisim|beden\w* degis|degistir)/;
const smallNumbers = "sifir bir iki uc dort bes alti yedi sekiz dokuz on".split(
  " ",
);
const interval = new RegExp(
  String.raw`\b(\d{1,3}|(?:on )?(?:${smallNumbers.join("|")})) (gun|hafta)(?:dur|dir|dan|den|\b)`,
);
function elapsed(q: string, when: number, follow: boolean) {
  if (!delivery.test(q) && !follow) return;
  if (
    /\b(?:is gun|siparis ver|satin al|kargoya|henuz|gelirse|gelmedi|geliyor|teslim edilirse|alamadim|onay|yatm|saticiya|depoya)/.test(
      q,
    )
  )
    return;
  if ((q.match(/\b\d+ gun/g) || []).length > 1) return;
  const relative = q.match(interval);
  if (
    relative &&
    !/^(?: sonra| icinde| kaldi| daha var| hakkim| mi kald)/.test(
      q.slice(relative.index! + relative[0].length),
    ) &&
    (/\b(?:once|evvel|alali|geceli|edileli|geleli|ulasali|bende|uzerinden)\b/.test(
      q,
    ) ||
      (follow &&
        /^((?:peki |ya |pardon )?\d+ gun)(?: oldu| gecti)?[?.!]*$/.test(q)))
  ) {
    const n = /^\d/.test(relative[1])
      ? Number(relative[1])
      : relative[1]
          .split(" ")
          .reduce((n, word) => n + smallNumbers.indexOf(word), 0);
    return n * (relative[2] === "hafta" ? 7 : 1);
  }
  if (/\b(?:evvelsi gun|onceki gun)\b/.test(q)) return 2;
  if (/\bdun\b/.test(q)) return 1;
  if (
    /\bbugun\b/.test(q) &&
    !/bugun iade|bugun geri/.test(q) &&
    !relative &&
    !datePattern.test(q)
  )
    return 0;
  const m = q.match(datePattern);
  if (
    !m ||
    /\b(?:son gunu [0-9]|iade tarihi|gondersem|gonderecegim)/.test(q) ||
    q.slice(m.index! + m[0].length).match(datePattern)
  )
    return;
  const dom = Number(m[1]);
  const month = m[2] ? Number(m[2]) - 1 : monthNames.indexOf(m[4]);
  const today = new Date(when * day);
  const priorDecember = month === 11 && today.getUTCMonth() === 0;
  const year =
    Number(m[3] || m[5]) || today.getUTCFullYear() - (priorDecember ? 1 : 0);
  const parsed = new Date(Date.UTC(year, month, dom));
  if (
    parsed.getUTCMonth() !== month ||
    parsed.getUTCDate() !== dom ||
    parsed.getUTCFullYear() !== year
  )
    return;
  const age = when - parsed.getTime() / day;
  return age >= 0 && age < 1000 ? age : undefined;
}

export function quantify(state: State, ticket: Ticket, reply: Reply): Reply {
  const customer = ticket.messages
    .filter((m) => m.from === "customer")
    .slice(-7);
  const questions = customer
    .map((m) => fold(m.body))
    .map((q) =>
      q.length > 350 || restricted.test(q) || stop.test(q) ? "" : q,
    );
  const last = questions.at(-1);
  if (
    !last ||
    reply.intent === "Canlı destek" ||
    /hassas bilgi|kapsamı dışındaki|eşleşmiyor|kapsamında değil/i.test(
      reply.summary || "",
    ) ||
    /eşleşmiyor/.test(reply.draft)
  )
    return reply;
  const fee = shipping(state, questions, reply);
  if (fee) return fee;

  // The return window starts on receipt, not purchase or refund approval.
  const prev = questions.at(-2) || "";
  const prior = questions.at(-3) || "";
  const previousReturn =
    (returnTopic.test(prev) ||
      exchange.test(prev) ||
      (returnTopic.test(prior) &&
        elapsed(prev, calendarDay(customer.at(-2)?.at), true) !== undefined)) &&
    !/para|odeme|hesabi|onay|kod|kargo|iade ettim/.test(prev);
  const returning = returnTopic.test(last);
  const swapping = exchange.test(last) || (!returning && exchange.test(prev));
  if (
    (!returning && !swapping && !previousReturn) ||
    /\b(iade (?:ettim|yaptim|gonderdim|etmek istemi|edildi)|kod|barkod|kargo ucret|is gun|satici|onay|hesabi|yatmadi|eksik|faturam yok|ambalaj\w* yok|kutusu\w* yok|kullandim)/.test(
      last,
    )
  )
    return reply;
  const refund = /\b(?:para|odeme|kartima|ucret iade|geri yatar)/.test(last);
  if (
    refund &&
    !/iade (?:edebil|etmek|yapabil)|geri (?:ver|gonder|yolla)/.test(last)
  )
    return reply;
  const when = calendarDay(customer.at(-1)?.at);
  let days = elapsed(last, when, previousReturn);
  if (
    days === undefined &&
    prev &&
    (returning ||
      (previousReturn &&
        /kac gunum|ne kadar kaldi|son gun|yarin/.test(last))) &&
    !/\d|dun|hafta|iade sure[mn] (?:dol|gec)/.test(last) &&
    !exchange.test(prev)
  ) {
    const then = calendarDay(customer.at(-2)?.at);
    const old = elapsed(prev, then, returnTopic.test(prior));
    if (old !== undefined) days = old + when - then;
  }
  if (
    days === undefined ||
    !Number.isFinite(days) ||
    !Number.isFinite(when) ||
    days < 0
  )
    return reply;
  const policy = singleFact(state, windowRule);
  if (!policy) return reply;
  const limit = Number(policy.match[1]),
    left = limit - days;
  const evidence = [policy.source];
  const lines: string[] = [];
  if (swapping) {
    const changeRule = state.articles.some((a) =>
      /\bdegisim\b/.test(fold(a.title + " " + a.body)),
    );
    if (changeRule) return reply;
    lines.push(
      "Doğrudan değişim için ayrı bir süre belirtilmemiş. İade seçeneğini de değerlendirebilirsiniz.",
    );
  }
  const tomorrow = /\byarin\b/.test(last);
  if (tomorrow && left >= 0) {
    lines.push(
      left > 1
        ? "Yarın da iade süresi içinde olursunuz."
        : left === 1
          ? "Yarın son gününüz görünüyor."
          : "Yarın standart süreyi aşmış olursunuz.",
    );
  }
  if (left > 0) {
    const dateAsked =
      tomorrow ||
      datePattern.test(last) ||
      /son gun|hangi gun|tarih|ne zaman bit|ne zamana kadar/.test(last);
    const due = new Intl.DateTimeFormat("tr-TR", {
      timeZone: "UTC",
      day: "numeric",
      month: "long",
    }).format((when + left) * day);
    lines.push(
      (tomorrow ? "" : `İade için ${left} gününüz var. `) +
        (dateAsked
          ? `Teslim tarihine göre ${limit} günlük süre ${due} günü doluyor. `
          : `${limit} günlük süre teslimatla başlıyor. `) +
        "Faturanızı ve orijinal ambalajı saklayın.",
    );
  } else if (!left)
    lines.push(
      `Bugün ${limit} günlük iade süresinin sınırındasınız. Başvuruyu bugün yapmanızı öneririm.`,
    );
  else
    lines.push(
      `Teslimatın üzerinden ${days} gün geçmiş. Standart ${limit} günlük iade süresi ${-left} gün önce dolmuş görünüyor. Ürünle ilgili bir sorun mu var, yoksa fikriniz mi değişti?`,
    );
  const step =
    left >= 0 &&
    !refund &&
    !swapping &&
    !tomorrow &&
    singleFact(state, returnSteps);
  if (step) {
    lines.push(
      "Hesabım → Siparişlerim bölümünde ürünü seçip “İade talebi oluştur” düğmesine dokunabilirsiniz.",
    );
    evidence.push(step.source);
  }
  if (refund) {
    const rule = singleFact(state, refundRule);
    if (!rule) return reply;
    lines.push(
      `İade onaylanırsa tutar ${rule.match[1]} iş gününde aynı ödeme yöntemine aktarılır.`,
    );
    evidence.push(rule.source);
  }
  return {
    ...reply,
    intent: swapping ? "Ürün değişimi" : "İade",
    draft: lines.join(" "),
    sources: [...new Set(evidence.map((p) => p.id))],
    evidence,
    handoff: left < 0 && /istisna|uzat|ozel onay/.test(last),
    confidence: "medium",
    summary: `Müşteri teslimattan ${days} gün sonra ${swapping ? "değişim" : "iade"} koşulunu soruyor.`,
    nextStep:
      left < 0
        ? "Süre aşıldığı için ürünle ilgili bir sorun olup olmadığını netleştirin."
        : "Teslim tarihini ve ürünün iade koşullarını kontrol edin.",
  };
}
