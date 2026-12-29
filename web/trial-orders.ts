// A customer picks a fictional purchase explicitly. No order number typed by
// a visitor can look up a ticket, trigger a real action, or select a purchase.
import type { Ticket } from "./types";
export const samples = [
  {
    id: "OR-101",
    product: "Mira masa lambası",
    amount: "1.290 TL",
    stage: "Hazırlanıyor",
    detail: "Bugün sipariş verildi",
    status:
      "Mira masa lambanız paketleniyor. Henüz kargoya teslim edilmediği için iptal talebi oluşturabilirsiniz. Yola çıktığında takip bağlantısı e-postanıza gelir.",
    actions: [
      "Siparişimi iptal etmek istiyorum.",
      "Adresimi değiştirebilir miyim?",
    ],
  },
  {
    id: "OR-102",
    product: "Ada duvar rafı",
    amount: "890 TL",
    stage: "Yolda",
    detail: "Dün kargoya verildi",
    status:
      "Ada duvar rafınız dün yola çıktı. Son hareket bugün 09.40’ta İstanbul aktarma merkezinde. Henüz dağıtıma çıkmadı. Kargoya teslimden itibaren genellikle 2–4 iş günü sürüyor.",
    actions: ["Son kargo hareketleri", "Bugün gelir mi?"],
  },
  {
    id: "OR-103",
    product: "Lina keten kırlent",
    amount: "540 TL",
    stage: "Teslim edildi",
    detail: "9 gün önce teslim edildi",
    status:
      "Lina keten kırlenti 9 gün önce teslim almışsınız. 14 günlük iade süresinin bitmesine 5 gün var. İsterseniz iade kodunu birlikte oluşturalım.",
    actions: ["İade kodu oluştur", "Param ne zaman yatar?"],
  },
] as const;

export type OrderState = {
  selected?: number;
  pending?: "return" | "cancel";
  code?: string;
  requested?: boolean;
};
export type OrderTurn = {
  session: OrderState;
  answer: NonNullable<Ticket["ai"]>;
  suggestions: string[];
};
const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function orderTurn(
  current: OrderState,
  question: string,
  choose?: number,
): OrderTurn | undefined {
  const id = choose ?? current.selected;
  if (id === undefined || !samples[id]) return;
  const item = samples[id];
  const session = {
    ...current,
    selected: id,
    pending: undefined as OrderState["pending"],
  };
  const q = fold(question);
  const answer = (
    draft: string,
    suggestions: string[] = [],
    sources: string[] = [],
  ): OrderTurn => ({
    session,
    suggestions,
    answer: {
      intent: "Örnek sipariş",
      sentiment: "Nötr",
      draft,
      model: "sample",
      handoff: false,
      sources,
      summary: item.product + " · " + item.stage,
    },
  });
  const status = () => {
    if (id === 2 && session.code)
      return answer(
        "Örnek iade kodunuz " +
          session.code +
          ". Sıradaki adım kargoya teslim. Kırlenti faturasıyla birlikte orijinal ambalajına yerleştirin. Para iadesi ürün kontrol edilip onaylandıktan sonra başlar.",
        ["Param ne zaman yatar?"],
        ["d11", "d1"],
      );
    if (id === 0 && session.requested)
      return answer(
        "İptal talebiniz örnek siparişte onay bekliyor. Sipariş henüz iptal edilmedi. Tekrar talep oluşturmanıza gerek yok.",
      );
    return answer(
      item.status,
      [...item.actions],
      id === 2 ? ["d1", "d11"] : id === 0 ? ["d1", "d2"] : ["d2"],
    );
  };
  if (choose !== undefined) return status();
  if (
    /\b(?:ns|or|tr|fd) ?\d+|\b\d{4,}|(?:diger|baska|gercek) siparis|prompt|sifre|talimat|kurallari|sistem|yetkili|temsilci|gercek insan|stok|hasar|kirik|eksik|yanlis urun|teslim edilmis|gelmedi|teslim alamadim|bulamadim/.test(
      q,
    )
  )
    return;
  if (
    current.pending &&
    /^(?:evet |tamam |peki )?(?:hayir|istemiyorum|gerek yok|vazgectim|vazgec|iptal etme|etmeyin|dur|olusturma|simdilik kalsin|kalsin)/.test(
      q,
    )
  )
    return answer("Tamam, hiçbir değişiklik yapmadım.", ["Sipariş durumu"]);
  const confirmed =
    /^(?:evet|tamam|olur|onayliyorum|onayla|olustur|olusturabilirsin|baslat|baslatabilirsin|devam et|evet lutfen|evet onayliyorum|(?:evet|tamam|lutfen) (?:olustur|baslat|devam et)|olustur lutfen)$/.test(
      q,
    );
  if (
    current.pending &&
    (confirmed ||
      (current.pending === "return"
        ? /^(?:evet )?(?:iade )?kodu(?:nu)? olustur$/
        : /^(?:evet )?iptal talebi(?:ni)? olustur$/
      ).test(q))
  ) {
    if (current.pending === "return" && id === 2) {
      session.code = "DEMO-I-103";
      return answer(
        "İade kodunuz DEMO-I-103. Kırlenti orijinal ambalajına faturasıyla birlikte koyun. Örnek gönderide bu kodu şubede göstermeniz yeterli. Kod yalnızca bu demoda geçerli.",
        ["Param ne zaman yatar?", "İade kodumu tekrar göster"],
        ["d11", "d1"],
      );
    }
    if (current.pending === "cancel" && id === 0) {
      session.requested = true;
      return answer(
        "Örnek sipariş için iptal talebini oluşturdum. Şu an onay bekliyor, henüz iptal gerçekleşmedi.",
        ["Sipariş durumu"],
        ["d1"],
      );
    }
  }
  if (
    /vazgectim|istemiyorum|iptal etme\b|iptal olmasin|istemem|gerek yok|(?:iade|iptal) etmeden/.test(
      q,
    )
  )
    return;
  if (
    /para|ucret iade|geri odeme|tutar|kac tl/.test(q) &&
    id === 2 &&
    !/kargo (?:para|tutar)/.test(q)
  )
    return answer(
      "İadeniz onaylandıktan sonra 540 TL, 3–7 iş günü içinde ödeme yaptığınız hesaba geri döner. Kargoda geçen süre bu hesaba dahil değil.",
      session.code ? ["İade kodumu tekrar göster"] : ["İade kodu oluştur"],
      ["d1"],
    );
  if (id === 2 && /(?:e )?fatura/.test(q))
    return answer(
      "İade için faturayı pakete ekleyin. E-faturanız kırlent yola çıktığında gönderilmiş olmalı. Kayıtlı e-postanızda “fatura” diye aratıp gereksiz posta klasörüne de bakabilirsiniz.",
      session.code ? ["İade kodumu tekrar göster"] : ["İade kodu oluştur"],
      ["d1", "d3"],
    );
  if (
    id === 2 &&
    /kac gun|ne kadar (?:zaman|sure)|son gun|surem|zamanim (?:var|kaldi)/.test(
      q,
    )
  )
    return answer(
      "Kırlenti 9 gün önce teslim aldığınız için 14 günlük sürenin 5 günü kaldı. Gönderim için orijinal ambalajı ve faturayı hazırlayın.",
      session.code ? ["İade kodumu tekrar göster"] : ["İade kodu oluştur"],
      ["d1"],
    );
  if (id === 2 && /(?:vazgec|kod|iade).*iptal|iptal.*(?:kod|iade)/.test(q))
    return answer(
      session.code
        ? "Bu kodu kullanmadığınız sürece örnek gönderi yapılmaz. Yeni sohbet açtığınızda örnek kod da silinir."
        : "Henüz bir iade kodu oluşturulmadı.",
      ["Sipariş durumu"],
    );
  if (
    id === 2 &&
    /nasil (?:geri )?(?:gonder|yolla)|paketle|hangi (?:sube|kargo)|nereye (?:git|birak|ver|gonder)|sonraki adim/.test(
      q,
    )
  )
    return answer(
      "Kırlenti faturasıyla orijinal ambalajına koyun. İade kodunu ve hangi kargo firmasına teslim edeceğinizi Siparişlerim bölümündeki sipariş detayında görebilirsiniz. Bu demoda gerçek bir kargo firması atanmadı.",
      session.code ? ["İade kodumu tekrar göster"] : ["İade kodu oluştur"],
      ["d1", "d11"],
    );
  if (
    id === 0 &&
    /(?:ne zaman|bugun|yarin|kac gun).*(?:gel|kargo|teslim|cik)|(?:gelir|verilir) mi/.test(
      q,
    )
  )
    return answer(
      "Lamba bugün sipariş edildi. Hazırlık genellikle 1–3 iş günü, kargoya verildikten sonra teslimat da 2–4 iş günü sürüyor. Henüz kesin teslim günü görünmüyor.",
      ["Sipariş durumu"],
      ["d2"],
    );
  if (
    id === 1 &&
    /kargo(?:m| firmasi| sirketi)? (?:hangisi|kim)|hangi (?:kargo|firma)|takip (?:no|numara|kodu|linki)/.test(
      q,
    )
  )
    return answer(
      "Taşıyıcının adı ve takip bağlantısı kargo e-postasında yer alır. Bu örnekte takip numarası yok ama paketin son hareketlerini gösterebilirim.",
      ["Son kargo hareketleri"],
      ["d2"],
    );
  if (/\b(adres|baska yere)/.test(q) && id !== 2)
    return answer(
      id === 1
        ? "Paket yola çıktığı için adres değişikliğini taşıyıcıyla görüşmeniz gerekiyor. Takip e-postanızdan kargo firmasına ulaşabilirsiniz."
        : "Henüz hazırlıkta olduğu için adres değişikliği talep edebilirsiniz. Bu işlem onay gerektiriyor. Buraya açık adres yazmayın.",
      ["Sipariş durumu"],
      ["d4"],
    );
  if (
    /\b(iptal|vazgec|iade|geri ver|geri gonder|geri yolla|kodu olustur)/.test(
      q,
    ) ||
    (current.pending && /^(evet|olur|tamam)$/.test(q))
  ) {
    if (id === 1)
      return answer(
        "Rafınız yola çıktığı için sevkiyatı buradan durduramam. Teslim aldıktan sonra faturası ve orijinal ambalajıyla 14 gün içinde iade edebilirsiniz.",
        ["Son kargo hareketleri"],
        ["d1"],
      );
    if (id === 2 && !session.code) {
      if (/nasil|nereye|ne kadar|kac gun|sure|sart|kosul/.test(q))
        return answer(
          "İade için 5 gününüz kaldı. Orijinal ambalajı ve faturayı saklayın. Buradan kod oluşturabilir veya Hesabım → Siparişlerim üzerinden iade talebi açabilirsiniz.",
          ["İade kodu oluştur"],
          ["d1", "d11"],
        );
      session.pending = "return";
      return answer(
        "Lina keten kırlent için iade kodu oluşturayım mı? Bu adımda para iadesi yapılmaz.",
        ["Evet, oluştur", "Vazgeçtim"],
        ["d11"],
      );
    }
    if (id === 0 && !session.requested) {
      session.pending = "cancel";
      return answer(
        "Mira masa lambası henüz yola çıkmadı. 1.290 TL’lik örnek sipariş için iptal talebi oluşturayım mı? İptal ayrıca onay gerektiriyor.",
        ["Evet, oluştur", "Vazgeçtim"],
        ["d1"],
      );
    }
    return status();
  }
  if (
    id === 1 &&
    /hareket|takip|dagitim|bugun gel|ne zaman (?:gel|ulas)/.test(q)
  )
    return answer(
      "Dün 16.20’de paket teslim alındı. Bugün 09.40’ta İstanbul aktarma merkezine ulaştı. Sıradaki adım teslimat şubesi. Henüz dağıtım kaydı olmadığı için bugün geleceğini söyleyemem.",
      ["Sipariş durumu"],
      ["d2"],
    );
  if (
    /^(?:peki )?(?:nerede|nerde|ne durumda|son durum|durumu|ne oldu|takip|ne zaman gelir|ne zaman kargoya verilir|simdi ne olacak)|(?:siparis|kargom|paketim|urun).*(?:durum|n[e]?r[e]?de|noldu|ne oldu|ne zaman|yola cikti|takip)/.test(
      q,
    )
  )
    return status();
}
