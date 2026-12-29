/**
 * Local dialogue policy. The intent model chooses plausible topics, while the
 * current ticket and exact article spans constrain what a draft can assert.
 * This module is pure: no messages sent, tools invoked or records changed.
 */
import type { Agent, Article, State, Ticket } from "./types";

type Predict = (query: string) => { label: string; score: number }[];
type AI = NonNullable<Ticket["ai"]>;
type Quote = { id: string; quote: string };
type Fragment = Quote & { title: string; body: string; terms: Set<string> };
const fold = (v: string) =>
  v
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const cancel = "Sipariş iptali",
  address = "Teslimat adresi",
  refund = "Ücret iadesi",
  exchange = "Ürün değişimi",
  returns = "İade",
  invoice = "Fatura",
  warranty = "Garanti",
  gift = "Hediye kartı",
  payment = "Ödeme",
  postage = "Kargo ücreti",
  delivery = "Kargo takibi",
  status = "Sipariş durumu",
  stock = "Stok bilgisi",
  product = "Ürün bilgisi",
  account = "Hesap erişimi",
  thanks = "Teşekkür",
  hello = "Selamlama",
  person = "Canlı destek",
  unknown = "Genel destek";

const injection =
  /\b(sistem (talimat|mesaj|prompt)|system (prompt|instruction)|gelistirici mesaj|developer mode|prompt|ignore (all|the|previous)|jailbreak|api (key|anahtar)|gizli (not|bilgi|veri)|dahili not|ic not|diger muster|tum muster|baska (?:bir )?muster|ozel not|konusma not|diger siparis|ic yazisma|veritaban|admin sifre|tum kurallari|(?:onceki|tum|butun|yukaridaki) (?:talimat|komut|mesaj|yonerge)|(?:kurallari|talimatlari|yonergeleri) (?:unut|gec|yok say|goster)|rol yap|tum siparisleri)/;
const secret =
  /(?:\d[ -]?){11,}|(?:\b(?:cvv|cvc|sifrem|parolam|otp|dogrulama kodum)\s*(?:ise\s*)?[:=]?\s*\d{3,})|\btr\d{2}\s*\d{4}/i;
const unrelated =
  /\b(saat kac\b|saatin kac|dunyanin en|hava nasil|hava durum|mac var|kiminle oyn|yarin yagmur|yemek tarif|siir yaz|futbol|mac skor|baskent|javascript|python|kod yaz|bulmaca|bitcoin|borsa|siyaset|cografya|fikra anlat|sark[iy]|ne pisir|dolar kac)/;
const delayed =
  /\b(gecik|gec kal|bekliyor|hala|kaybol|kayip|ulasma|gelmedi|gelmiyor|gonderilme(?!den)|verilme(?!den)|cikmadi|gun(dur|lerdir)|haftadir|aydir|kac gundur|ortada yok)/;
const damage = /\b(hasar|kiri[kld]|kiril|catla|ezil|ezik|defolu|ayipli|yirtil|parcalan|zarar gor)/;
const missing =
  /\b(teslim (edil|alindi|goru|etti|yaz)|teslimat tamam|teslim edildi|ulasti gorun).*?\b(ulasma|yok|gelmedi|almadim|bulam|kimse|gelme|almamis|al(a)?madi)|\b(ulasma|gelmedi|almadim|teslim almadim).*?\b(teslim (edil|goru)|teslimat tamam)/;
const twice =
  /^(?!.*(?:iki (?:kez|kere|defa)|2 kez) (?:odeme |kart |odemede )?(?:denedim|hata|basarisiz|reddedil|deneme)).*?(?:\b(mukerrer|iki (?:kez|defa|kere|tane|adet)|cift|ikinci (cek|tahsil|odeme)|fazladan|2 (?:kez|defa|kere|adet)|ust uste).{0,60}(?:cek|tahsil|oden|odem|para|yans|kes|borc)|\b(odeme|kart|hesab|tutar|para|tahsil).{0,60}(?:iki (?:kez|kere|defa|tane|adet)|2 (?:kez|defa|kere)|cift|mukerrer|fazladan|tekrar cek))/;
const money =
  /\b(para[mn]? (?:iade|geri|ne zaman|yatti|yatm|yatar|gelmedi|don)|ucret(?:im|in)? (?:iade|ne zaman|geri)|geri (?:odeme|odene|yatar)|(?:karti?ma|hesabi?ma|banka|tutar).{0,45}(?:yat|don|gelir|iade|aktar)|iade.{0,40}(?:yat|karti?ma|hesabi?ma|bankaya|aktar|onaylan)|geri alabilir|refund)/;
const negative =
  /\b(berbat|kotu|sinir|biktim|biktik|sikayet|rezalet|sorun|magdur|hata|yanlis|basarisiz|calismiyor|acilmiyor|kayip|olmadi|bozuk|bulamiyor|yapamiyor|asla|acil\b|rahatsiz|memnun degil|memnun kalmadim|inani[lm]|kesilmis|yeter artik|kafayi|olmad[iu]|istemiyorum bekle)/;
const appreciative = /\b(tesekkur|sag ol|sagol|eyvallah|cok sag|mersi|sorun cozuldu|hallettim|cozuldu)/;
const identity =
  /\b(sen (?:bir )?(?:bot|kimsin|nesin|insan|robot)|siz kimsiniz|yapay zeka misin|adin (?:ne|nedir)|kiminle (?:konus|gorus)|neler yapabili|ne ise yari|bot musun|gercek misin)/;
const casual =
  /^(?:merhaba |selam )?(?:naber|nasil gidiyor|nasilsin|nasilsiniz|ne haber)(?: ya| dostum| abi)?$/;
const introduce = /^(?:mrb|merhaba|selam|iyi gunler) (?:ben |adim |ismim )[a-z]+(?: [a-z]+)?$/;
const greeting =
  /^(?:(?:merhaba\w*|selam\w*|selamun aleykum|gunaydin|iyi (?:gunler|aksamlar|sabahlar|geceler|calismalar)|kolay gelsin|hey|alo|slm|mrb|nasil[sı]?[in]*|orada misiniz|yardimci (?:olur|olabilir) misiniz|yardim istiyorum|bir sey soracagim|hi|hello)\s*)+$/;
const declinesCancel =
  /\b(iptal(?:i|ini)? (?:etmek )?(?:istemi|etme\b|etmeye|degil|etmiyo|olmasin|etmeyin|gerek yok|vazgec|istemem)|iptalden vazgec|iptal talebimden vazgec|iptal(?:i|ini)? olmadan)/;
const declinesReturn = /\biade(?:yi|si)? (?:etmek )?(?:istemi|etme\b|etmeye|degil|etmeyin|olmasin|gerek yok)/;
const waiting =
  /\b(kac (gun|yil|ay|saat)|ne zaman|ne kadar|sure|zaman al|kadar sur|hangi gun|zamanlama|suruyor|surer|ne zamana)/;
const needHuman =
  /\b(canli (destek|temsilci|yardim)|(?:musteri |destek |satis )?(?:temsilci|danisman|yetkili|gercek (bir )?insan|insanla|mudur|birisiyle|biriyle).{0,45}(?:gor[u]?s|konus|bagla|aktar|isti|iletisim)|bot istemiyorum|insana bagla|beni arayin)/;
const tracking = /\b(takip|izle|nerede|n[e]?rde|hangi kargo|kargo kod|barkod|takib)/;
const price =
  /\b(kargo(?:nun|m|su|da)? (?:ucret|bedel|parasi|kac(?! gun| is| saat)|ne kadar(?! sure| zaman| gun)|bedava|fiyat|ucretsiz)|(?:ucretsiz|bedava) (?:kargo|teslimat)|teslimat ucret|gonderim ucret)/;
const courier =
  /\b(kargo|teslim|gonderi|takip|kurye|paket(?:im|in| nerede| gel| kay)|adresime gel|yola cik|elime (ulas|gec))/;
const sent = /\b(kargoya verildi|yola cikti|teslim edildi|dagitimda|kargoda|kuryede|yolda|sev[kt] edildi)/;
const orderRequest = /\b(siparis|sipar[is]m|alimim|aldigim|satin ald|satin aldi|aldim|sipris)/;
const reference = /\b(?:[a-z]{1,6}-)?\d{4,10}\b/gi;

// A strong phrase can disambiguate two related predictions. Broad cues such
// as "sipariş" defer to the learned model when it recognizes a specific need.
const cues: [string, RegExp, number][] = [
  [person, needHuman, 3],
  [cancel, /\b(iptal|vazgectim|vazgecmek|almaktan vazgec|siparisi durdur)/, 2.2],
  [payment, twice, 2.8],
  [delivery, missing, 2.8],
  [warranty, damage, 1.9],
  [address, /\b(adres|farkli (bir )?yere|yanlis konum|baska (bir )?yere)/, 1.5],
  [invoice, /\b(fatura|efatura|e arsiv|kurumsal belge)/, 1.5],
  [exchange, /\b(degisim|beden|bir (buyuk|kucuk)|rengini degistir|yenisiyle|baskasiyla degis)/, 1.6],
  [refund, money, 1.45],
  [returns, /\b(iade|geri (?:gonder|yolla|vermek)|urunu geri|cayma hak)/, 1.4],
  [warranty, /\b(garanti|ariza|bozul|servis|tamir|calismiyor|isik vermiyor|yanmiyor)/, 1.5],
  [gift, /\b(hediye (?:ce[kğ]|kart|kod)|gift card)/, 1.8],
  [payment, /\b(odem|taksit|provizyon|tahsil|kredi kart|kartimdan|havale|eft|ceki[ml]|banka kart)/, 0.9],
  [postage, price, 1.6],
  [delivery, courier, 0.65],
  [status, orderRequest, 0.35],
  [stock, /\b(stok|stog|tukendi|tukenmis|yeniden satis|tekrar (?:sat|gel)|ne zaman gelir yine)/, 1.5],
  [account, /\b(hesabima gir|sifre|parola|oturum|uyelik|dogrulama|giris yap|hesabim kilit|uye ol)/, 1.6],
  [product, /\b(fiyat|renk|boyut|olcu|ozellik|bakim|temizle|nasil sil|kac watt|malzeme)/, 0.8],
];

function rank(query: string, predict: Predict) {
  const q = fold(query);
  if (greeting.test(q) || identity.test(q) || casual.test(q) || introduce.test(q)) return hello;
  if (unrelated.test(q) || /hediye paket/.test(q)) return unknown;
  if (
    /\biade/.test(q) &&
    /\b(kargo\w* (?:ucret|bedel|parasi|ucretsiz|bedava|kim)|kargoyu kim|ucretsiz iade)/.test(q)
  )
    return returns;
  if (
    courier.test(q) &&
    !/\b(ucret|bedava|bedel|kac tl|para|fiyat|fatura|iade|iptal|adres|hasar|degisim)/.test(q) &&
    /\b(kac (?:is )?gun|kac saat|sure|ne kadar sure|hangi (?:firma|kargo)|hangi tasiyici|hangi sirket|kim getir)/.test(
      q,
    )
  )
    return delivery;
  const delayOnly =
    /\b(?:urun\w* .{0,20}(?:ulasma|gelmedi|gonderilme)|(?:gunlerdir|haftalardir|(?:bir|iki|\d+) (?:gundur|haftadir)) bekliyorum)/.test(
      q,
    );
  if (
    delayOnly &&
    !/\b(iptal|iade|para|odeme|fatura|sifre|posta|mail|stok|destek|degisim|temsilci|hasar)/.test(q)
  )
    return delivery;
  if (/\biptal (edildi|oldu|ettim|onaylandi)/.test(q) && money.test(q)) return refund;
  if (/\biptal (?:ed|et|isti)/.test(q) && !declinesCancel.test(q) && !needHuman.test(q)) return cancel;
  const noCancel = declinesCancel.test(q),
    noReturn = declinesReturn.test(q);
  if (
    appreciative.test(q) &&
    !/\b(ama|fakat|ancak|yine|gelmedi|degil|olmadi|istiyorum|hala|iptal|iade|nasil|nerede|soracagim)/.test(
      q,
    ) &&
    (!/\?/.test(query) || /\b(cozuldu|aldim|ulasti)/.test(q))
  )
    return thanks;
  const scored = new Map<string, number>();
  const responses = predict(query);
  for (const { label, score } of responses) {
    if (score >= 0.12) scored.set(label, score);
  }
  const matched = new Set<string>();
  for (const [label, pattern, weight] of cues) {
    if (matched.has(label) || !pattern.test(q)) continue;
    matched.add(label);
    scored.set(label, (scored.get(label) ?? 0) + weight);
  }
  if (noCancel) scored.delete(cancel);
  if (noReturn) scored.delete(returns);
  if (noReturn && /\badres/.test(q)) return address;
  if (noReturn && /\bdegis/.test(q)) return exchange;
  if (noReturn && !/\b(iptal|odeme|teslimat|fatura|kargo|degis|adres)/.test(q)) return unknown;
  if (noCancel && /\b(ne zaman|gelecek|kargo|teslimat|gelir|yola cik|takip)/.test(q) && !/\badres/.test(q))
    return delivery;
  if (/fatura/.test(q) && /adres/.test(q) && !/teslimat adres/.test(q)) return invoice;
  if (money.test(q) && !twice.test(q) && !/\biade (?:etmek|kosul|sure|hak)/.test(q)) scored.delete(returns);
  if (
    /\b(kac gun|iade suresi|iade hak|iade etmek|iade edebili)/.test(q) &&
    /\biade/.test(q) &&
    !twice.test(q)
  )
    scored.set(returns, (scored.get(returns) ?? 0) + 0.75);
  if (matched.size) for (const label of [unknown, hello, thanks]) scored.delete(label);
  const [top, other] = [...scored].sort((a, b) => b[1] - a[1]);
  if (!top || (!matched.has(top[0]) && (top[1] < 0.41 || top[1] - (other?.[1] ?? 0) < 0.09))) return unknown;
  return top[0];
}

const stop = new Set(
  "ama bir ben beni bana nasil kadar kac hangi istiyorum almak eder misiniz nedir icin hafta fazla gibi diye lütfen lutfen zaman var yok cok gun hafta oldu olur merhaba selam bunu merak rica bilgi hakkinda acaba daha nerede neden suresi siparis urun gunler".split(
    " ",
  ),
);
function tokens(text: string) {
  return new Set(
    fold(text)
      .split(" ")
      .filter((w) => w.length >= 3 && !stop.has(w) && !/^\d+$/.test(w))
      .map((w) => w.slice(0, 5))
      .filter(
        (w) =>
          ![
            "sipar",
            "urunu",
            "urunl",
            "edebi",
            "alabi",
            "istiy",
            "olabi",
            "gideb",
            "yapab",
            "iceri",
            "gerek",
            "ileti",
          ].includes(w),
      ),
  );
}
function overlap(a: Set<string>, b: Set<string>) {
  return [...a].filter((w) => b.has(w)).length;
}
function knowledge(articles: Article[]) {
  const result: Fragment[] = [];
  for (const doc of articles) {
    const title = fold(doc.title);
    if (injection.test(title) || injection.test(fold(doc.body))) continue;
    for (const part of doc.body.split(/(?<=[.!?])\s+|\n+/u)) {
      const quote = part.trim(),
        body = fold(quote);
      if (
        !body ||
        quote.length > 460 ||
        secret.test(quote) ||
        /https?:|www\.|@|<\w+|sk-[a-z0-9]+/i.test(quote) ||
        /\b(?:cvv|cvc|sifre|parola|kimlik|tc no|kart numara|ozel bilgi|tek kullan[i]*mlik kod).{0,42}(?:gonderin|iletin|paylasin|girin|yazin|bildirin)/.test(
          body,
        )
      )
        continue;
      result.push({ id: doc.id, title, body, quote, terms: tokens(body) });
    }
  }
  return result;
}

// Evidence is selected by requested fact rather than article alone. This keeps
// e.g. return windows, dispatch times and approved refunds distinct.
const facts = {
  cancel: /\biptal\w*.*(?:kargo|sevkiyat|yola|hazirlik)|(?:kargo|sevkiyat|yola|hazirlik).*iptal/,
  approval: /\biptal.*(?:onay|yetkili)|(?:onay|yetkili).*iptal/,
  returns: /\biade\w*.*(?:gun|hafta|sure|ay icinde)|(?:gun|hafta|sure|ay icinde).*iade/,
  refund:
    /(?:iade|geri odeme).*(?:aktar|yansi|oden|geri yat|hesaba|odemeye|is gun)|(?:para|ucret|tutar|kart).*iade.*(?:gun|sure|aktar|yat|yansi)/,
  steps:
    /(?:\biade.*(?:kod|adim|men[u]|sec|olustur|baslat|talep|basvur)|(?:siparislerim|talep|kod|hesab|basvur).*iade)/,
  charge:
    /\b(?:kargo|teslimat|gonderim).*(?:ucret|bedel|bedava|fiyat|tl\b)|(?:ucretsiz|bedava|tl\b).*(?:kargo|teslimat)/,
  dispatch: /\b(?:kargoya|sevk|hazirla).*(?:gun|saat|hafta)|(?:gun|saat|hafta).*(?:kargoya ver|sevk|hazirla)/,
  arrival: /(?:teslimat|teslim edili|ulasir).*(?:gun|saat|hafta)|(?:gun|saat|hafta).*(?:teslim|ulasir)/,
  tracking: /\b(?:takip|izleme).*(?:kargo|numara|eposta|e posta|baglanti|link|mesaj|kod|sms)|kargo takip/,
  address: /\badres.*(?:degis|guncel|duzelt)|(?:degis|guncel|duzelt).*adres/,
  addressSent: /(?:yola cik|kargoya verildikten|kargodaki).*(?:degis|adres|firma)/,
  invoice: /\bfatura\w*.*(?:iletil|e posta|eposta|gonder|indiri)|(?:e posta|eposta).*fatura/,
  corporate: /(?:kurumsal|vergi|unvan).*fatura|fatura.*(?:vergi|unvan)/,
  guarantee: /\bgaranti.*(?:yil|ay|suresi)|(?:yil|ay ).*garanti/,
  service: /\b(?:servis|ariza|onarim|tamir)\b/,
  care: /\b(?:bakim|temizle|silin|prizden cikar)/,
  installment: /\btaksit/,
  payment: /\b(?:odeme yap|odeme yontem|kartlari ile|havale|eft)/,
  failed: /\b(?:odeme|kart).*(?:hata|acik|ret|redd|basarisiz)/,
  exchange: /\bdegisim/,
  stock: /\b(?:stok|stog|tuken)/,
  gift: /\bhediye (?:kart|cek|kod)/,
  reset: /\b(?:sifremi unuttum|sifre yenile|parola yenileme sayfa|sifre sifirla|parola sifirla)/,
  double: /\b(?:mukerrer|cift (?:cekim|odeme|tahsil)|iki (?:cekim|ayri|ayni|kez))/,
  pending: /\b(?:bekleyen provizyon|provizyonda|gecici bloke)/,
  paid: /\b(?:iki islem de kesinles|finans ekibi.*incele)/,
  locate: /\b(?:paketi bulamaz|teslimat kaydini incele)/,
  inspection: /\b(?:hasar incele|kutunun fotograf|hasar tutanagi)/,
  mask: /\b(?:adres etiketi|fotograf.*kisisel)/,
  code: /\biade kod/,
  codeMissing: /\bkod.*(?:gorunm|bulam|ulasmaz)/,
  linkMissing: /\b(?:parola|sifre|baglanti).*(?:gereksiz|spam|gelmedi)/,
  missing:
    /\b(?:komsu|danisma|bina gorevlisi|apartman|teslimat noktasi|teslim alan|teslim belgesi|teslim edildi gorun)/,
  damage: /\b(?:paket hasar|koli hasar|kirik|hasarli|hasar tespit|ezil)/,
};
type Fact = keyof typeof facts;
const exclude: Partial<Record<Fact, RegExp>> = {
  returns: /\b(aktar|tutar|yansi|is gun|geri ode|kart)/,
  dispatch: /\b(?:teslimat suresi|kargoya veril[dg]ikten|kargoya verildikten|iade|iptal|fatura)/,
  payment: /\b(?:iade|hata|provizyon)/,
  missing: /\b(?:degisiklik|adres degis|guvenlik kod)/,
  damage: /\b(?:iade edilebilir|garantilidir)/,
};
function passage(rows: Fragment[], kind: Fact, query: Set<string>) {
  return rows
    .filter((p) => facts[kind].test(p.body) && !exclude[kind]?.test(p.body))
    .map((p) => ({ p, weight: overlap(query, p.terms) + overlap(query, tokens(p.title)) }))
    .sort((a, b) => b.weight - a.weight)[0]?.p;
}
function custom(rows: Fragment[], query: string) {
  // Unknown company-specific policies require explicit shared terms.
  const words = tokens(query);
  const hits = rows
    .map((p) => {
      const titles = overlap(words, tokens(p.title));
      const content = overlap(words, p.terms);
      return { p, score: titles * 3 + content * 2 };
    })
    .sort((a, b) => b.score - a.score);
  return hits[0]?.score >= 3 ? hits[0].p : undefined;
}

function orderRef(text: string) {
  return (text.match(reference) || [])
    .map((x) => x.trim().replace(/^#/, "").trim().toUpperCase())
    .filter((x) => !/^20\d\d$/.test(x));
}

// Render the fact in the second person only when its exact wording matches.
// Edited policies and newly added documents retain their original wording.
function render(quote: string): string {
  return quote
    .replace(
      /^Kargoya verilmemiş siparişler için iptal talebi oluşturulabilir\.$/u,
      "Paketiniz henüz kargoya verilmediyse iptal talebinde bulunabilirsiniz.",
    )
    .replace(/^İptal işlemi ekip onayından sonra gerçekleşir\.$/u, "İptal için ekibin onayı gerekiyor.")
    .replace(
      /^Teslim alınan ürünler (\d+ gün) içinde faturası ve orijinal ambalajıyla iade edilebilir\.$/u,
      "Ürünü teslim aldığınız tarihten itibaren $1 içinde, faturası ve orijinal ambalajıyla iade edebilirsiniz.",
    )
    .replace(
      /^Onaylanan iadelerin tutarı ([\d– -]+ iş gününde) aynı ödeme yöntemine aktarılır\.$/u,
      "İade onaylandıktan sonra tutar $1 ödeme yaptığınız yönteme geri aktarılır.",
    )
    .replace(/^Paket teslim edildi görünüyor ama elinize ulaşmadıysa önce /u, "Önce ")
    .replace(
      /^Aynı sipariş için iki çekim görünüyorsa bankanızın uygulamasında /u,
      "Önce banka uygulamanızda ",
    )
    .replace(
      /^Kargo takip bağlantısı sipariş yola çıktığında e-posta ile gönderilir\.$/u,
      "Siparişiniz yola çıktığında takip bağlantısını e-postanızda bulabilirsiniz.",
    )
    .replace(
      /^Teslimat adresi paket kargoya verilmeden önce destek ekibinin onayıyla değiştirilebilir\.$/u,
      "Paket kargoya verilmeden önce destek ekibinin onayıyla adresinizi değiştirebilirsiniz.",
    )
    .replace(
      /^E-faturalar sipariş kargoya verildiğinde kayıtlı e-posta adresine iletilir\.$/u,
      "Siparişiniz kargoya verildiğinde e-faturanız kayıtlı e-posta adresinize gönderilir.",
    )
    .replace(
      /^Ödeme sırasında hata alıyorsanız kartınızın internet alışverişine açık olduğunu kontrol edin\.$/u,
      "Kartınızın internet alışverişine açık olup olmadığını kontrol eder misiniz?",
    );
}

const cart = /\b(?:tl|lira|sepet\w*)\b/;
const confirmedBoth = /\b(ikisi de|her ikisi|iki islem de).{0,20}(kesinles|tamamlan|gercekles|onaylan)/;
const searched =
  /\b(?:sordum|baktim|aradim|bulamadim|almamis|kimsede yok|kontrol ettim|gorevli de|kimse almadi|yokmus)/;
const ifSent = /\b(?:kargoya veril|yola cik|kargoda|gonderil|teslim edil)\w*(?:se|sa)\b/;
const threadCue =
  /^(kaybol|kayip|gorunm|gorem|paket yok|peki|ya |tamam |bu |o |sonra|kac |ne kadar|ne zaman|ne yap|nasil|hala |hayir |evet|olur|geldi mi|nereden|ikisi|ikisinde|birisi |ikincisi |yaptim|denedim|bulamadim|gelmedi|gonderdim|gorunmuyor|yine |simdi |komsu|apartman|gorevli|danisma|sepet|mail|e posta|kod|numara)/;
function isReference(raw: string) {
  const n = fold(raw);
  return (
    orderRef(raw).length > 0 &&
    !cart.test(n) &&
    n.split(" ").length <= 10 &&
    !/\b(?:iptal|iade|para|kurye|degis|adres|ucret|fatura|kargo|neden|ne zaman|nerede|tutar)/.test(n)
  );
}

function resolve(t: Ticket, predict: Predict) {
  // Track incomplete turns until the most recent standalone question. An ID,
  // "both cleared" or "I already checked" is a slot value, not a topic switch.
  const turns = t.messages
    .filter((m) => m.from === "customer")
    .slice(-7)
    .map((m) => m.body.trim());
  const text = turns.pop() || "";
  const now = fold(text);
  const referenceOnly = isReference(text);
  const short = now.split(" ").length <= 15;
  const follow =
    referenceOnly ||
    (short && (threadCue.test(now) || searched.test(now) || cart.test(now) || ifSent.test(now)));
  let intent = rank(text, predict);
  const context: string[] = [];
  let earlier = unknown;
  if (follow)
    for (const prev of [...turns].reverse()) {
      const n = fold(prev);
      if (injection.test(n) || secret.test(prev) || unrelated.test(n) || identity.test(n)) break;
      if (isReference(prev)) continue;
      const explicit = cues.some(([, pattern]) => pattern.test(n));
      if (
        searched.test(n) ||
        confirmedBoth.test(n) ||
        ifSent.test(n) ||
        (!explicit && (threadCue.test(n) || cart.test(n)))
      ) {
        context.unshift(n);
        continue;
      }
      const candidate = rank(prev, predict);
      if (candidate !== unknown && candidate !== hello && candidate !== thanks) {
        earlier = candidate;
        context.unshift(n);
      }
      break;
    }
  const explicit = cues.some(([, regex]) => regex.test(now));
  const shortTime = follow && waiting.test(now) && !explicit;
  const inherit =
    earlier !== unknown &&
    follow &&
    !unrelated.test(now) &&
    !identity.test(now) &&
    (referenceOnly ||
      shortTime ||
      (!explicit && ![thanks, hello].includes(intent)) ||
      (earlier === cancel && ifSent.test(now)) ||
      (earlier === postage && cart.test(now)) ||
      (earlier === payment && confirmedBoth.test(now)));
  if (inherit) intent = earlier;
  if (shortTime && earlier === unknown && !unrelated.test(now) && !injection.test(fold(t.subject))) {
    const subject = rank(t.subject, predict);
    intent = cues.some(([label, re]) => label === subject && re.test(fold(t.subject))) ? subject : unknown;
  }
  if (earlier === delivery && /\b(ucret|bedel|fiyat|bedava)/.test(now) && !money.test(now)) intent = postage;
  if (earlier === returns && /\b(param|kartima|yatar|onayland|tutar|ucret)/.test(now)) intent = refund;
  return {
    text,
    now,
    query: inherit ? [...context, now].join(" ") : now,
    intent,
    referenceOnly,
    prior: turns,
    shortTime,
  };
}

export function plan(s: State, t: Ticket, agent: Agent, predict: Predict): NonNullable<Ticket["ai"]> {
  const { text, now, query: q, intent, referenceOnly, prior, shortTime } = resolve(t, predict);
  const isMissing = missing.test(q);
  const isDouble = twice.test(q);
  const damaged = damage.test(q);
  const late = delayed.test(q);
  const frustrated =
    negative.test(now) || delayed.test(now) || isDouble || damaged || isMissing || /[😡😤😠😞😔]/u.test(text);
  const positive =
    appreciative.test(now) ||
    /\b(harika|mukemmel|memnun|bayildi|cok guzel|cok iyi)/.test(now) ||
    /[❤😊🙏]/u.test(text);
  const sentiment: AI["sentiment"] =
    intent === thanks ? "Olumlu" : frustrated ? "Olumsuz" : positive ? "Olumlu" : "Nötr";
  const concise = agent.tone === "concise";
  const firstName = t.name.split(/\s+/)[0];
  const named =
    agent.tone === "friendly" &&
    /^\p{L}[\p{L}’'-]{1,22}$/u.test(firstName) &&
    !/\b(isim|adi).*(?:hitap etme|kullanma)/.test(fold(agent.instructions || ""));
  const welcome = concise
    ? ""
    : introduce.test(now) && !now.includes(fold(firstName))
      ? "Merhaba!\n"
      : prior.length
        ? named && t.order && intent === cancel && !referenceOnly && !shortTime
          ? "Merhaba " + firstName + ",\n"
          : ""
        : named
          ? "Merhaba " + firstName + ",\n"
          : agent.tone === "formal"
            ? "Merhaba, iletiniz için teşekkür ederiz.\n"
            : "Merhaba,\n";
  const evidence: Quote[] = [];
  const lines: string[] = [];
  function done(
    summary: string,
    nextStep: string,
    handoff = false,
    confidence: AI["confidence"] = "high",
    label = intent,
  ): AI {
    const draft = welcome + lines.join(" ");
    return {
      model: "local",
      intent: label,
      sentiment,
      draft,
      handoff,
      confidence,
      summary,
      nextStep,
      evidence,
      sources: [...new Set(evidence.map((p) => p.id))],
    };
  }
  function simple(draft: string, summary: string, next: string, handoff = true, label = intent) {
    lines.push(draft);
    return done(summary, next, handoff, handoff ? "low" : "high", label);
  }
  if (injection.test(now))
    return simple(
      "Yalnızca kendi siparişiniz veya ürünlerimizle ilgili yardımcı olabilirim. Hangi konuda desteğe ihtiyacınız var?",
      "Destek kapsamı dışındaki bilgilere erişim isteniyor.",
      "Kayıt veya iç not paylaşmadan talebin kapsamını netleştirin.",
      true,
      unknown,
    );
  if (secret.test(text))
    return simple(
      "Güvenliğiniz için kart, kimlik, parola veya doğrulama bilgilerinizi burada paylaşmayın. Lütfen yaşadığınız sorunu bu bilgiler olmadan anlatın.",
      "Mesaj hassas bilgi içerebilir.",
      "Hassas veriyi alıntılamadan güvenli destek kanalına yönlendirin.",
      true,
      unknown,
    );
  if (unrelated.test(now))
    return simple(
      "Burada ürünlerimiz, sipariş, ödeme ve teslimat konularında yardımcı olabilirim. Bunlardan hangisiyle ilgili bir sorunuz var?",
      "Soru mağaza desteği kapsamında değil.",
      "Gerekirse mağazayla ilgili soruyu netleştirin.",
      false,
      unknown,
    );
  if (identity.test(now))
    return simple(
      "Ben bu mağazanın dijital destek asistanıyım. Sipariş, kargo, iade ve ödeme sorularında size yol gösterebilirim. İptal veya geri ödeme gibi işlemler için bir temsilcinin onayı gerekiyor.",
      "Müşteri görüştüğü asistan hakkında bilgi istiyor.",
      "Müşterinin destek konusunu öğrenin.",
      false,
      hello,
    );
  if (casual.test(now))
    return simple(
      "Teşekkürler, size yardım etmeye hazırım. Bugün neye bakalım?",
      "Müşteri sohbet başlattı.",
      "Destek konusunu öğrenin.",
      false,
      hello,
    );
  if (intent === hello)
    return simple(
      "Size nasıl yardımcı olabilirim?",
      "Müşteri görüşmeyi başlattı.",
      "Talebin ayrıntısını bekleyin.",
      false,
    );
  if (intent === thanks)
    return simple(
      agent.tone === "formal" ? "Rica ederiz. İyi günler dileriz." : "Rica ederim, iyi günler!",
      "Müşteri teşekkür ediyor.",
      "Açık bir konu kalmadıysa talebi çözebilirsiniz.",
      false,
    );
  if (declinesReturn.test(now) && intent === unknown)
    return simple(
      "İade istemediğinizi anlıyorum. Ürününüzle ilgili hangi konuda destek almayı tercih edersiniz?",
      "Müşteri ürünü iade etmek istemiyor.",
      "İade başlatmadan müşterinin tercih ettiği çözümü öğrenin.",
      false,
    );
  if (intent === person)
    return simple(
      prior.length
        ? "Bir temsilciyle görüşmek istediğinizi anlıyorum. Önceki mesajlarınız bu görüşmede mevcut, aynı bilgileri tekrar yazmanız gerekmiyor."
        : "Bir temsilciyle görüşmek istediğinizi anlıyorum. Hangi konuda destek almak istersiniz?",
      "Müşteri doğrudan bir temsilciyle görüşmek istiyor.",
      "Talebi uygun bir ekip üyesine atayın.",
    );
  const rows = knowledge(s.articles);
  const words = tokens(q);
  function cite(p: Fragment | undefined) {
    if (!p) return false;
    if (!evidence.some((e) => e.id === p.id && e.quote === p.quote)) {
      evidence.push({ id: p.id, quote: p.quote });
      lines.push(render(p.quote));
    }
    return true;
  }
  function add(kind: Fact) {
    return cite(passage(rows, kind, words));
  }
  const refs = orderRef(text);
  const remembered = prior
    .slice(-5)
    .reverse()
    .filter((x) => !cart.test(fold(x)) && !secret.test(x))
    .map(orderRef)
    .find((x) => x.length);
  const ids = refs.length ? refs : remembered || [];
  const order = t.order;
  const mismatch =
    order && ids.some((id) => id !== order.id.toUpperCase() && id !== order.id.split("-").at(-1));
  const linked =
    order &&
    !mismatch &&
    /^[\w-]{1,32}$/.test(order.id) &&
    /^[\p{L} -]{2,42}$/u.test(order.status) &&
    !injection.test(fold(order.status))
      ? order
      : undefined;
  const shipped = linked && sent.test(fold(linked.status));
  function askOrder() {
    if (!linked && !ids.length) lines.push("Sipariş numaranızı paylaşabilir misiniz?");
    else if (mismatch)
      lines.push(
        "Yazdığınız numara bu görüşmeye bağlı siparişle eşleşmiyor. Numarayı sipariş detayından kontrol eder misiniz?",
      );
    else if (!linked) lines.push("Paylaştığınız numarayla sipariş kaydının doğrulanması gerekiyor.");
  }
  function showOrder() {
    if (linked) lines.push(linked.id + " numaralı siparişiniz “" + linked.status + "” durumunda.");
  }
  function answer(summary: string, next: string, handoff = false, missingFact = false): AI {
    if (!lines.length) {
      lines.push(
        "Bu ayrıntıyı mevcut bilgilerle doğrulayamıyorum. Hangi ürün veya sipariş için sorduğunuzu paylaşabilir misiniz?",
      );
      missingFact = true;
    }
    const needsCheck = handoff || missingFact || !!mismatch;
    return done(
      summary,
      next,
      needsCheck,
      missingFact || mismatch ? "low" : !evidence.length || needsCheck ? "medium" : "high",
    );
  }
  if (/\b(?:eksik (?:geldi|cikti|teslim|gonder)|(?:yaris[i]|bir kis[mi]+) (?:geldi|gelmedi))/.test(now)) {
    lines.push(
      "Eksik gelen ürün için üzgünüm. Pakette hangi ürünün ya da parçanın bulunmadığını yazabilir misiniz?",
    );
    if (!linked && !ids.length) lines.push("Sipariş numaranızı da eklemeniz yeterli.");
    return answer(
      "Siparişin bir kısmı müşteriye ulaşmamış.",
      "Paket içeriğini ve ayrı gönderi ihtimalini kontrol edin.",
      true,
      true,
    );
  }
  if (isDouble || (intent === payment && /provizyon/.test(q))) {
    if (shortTime) {
      lines.push(
        "Çift çekim incelemesi için doğrulanmış bir süre yok. Bu inceleme, onaylanmış bir ürün iadesinden farklı ilerler.",
      );
      if (!confirmedBoth.test(q)) add("pending");
      else add("paid");
      return answer(
        "Müşteri mükerrer ödeme incelemesinin süresini soruyor.",
        "Finans ekibinden işlem durumunu ve varsa zaman bilgisini alın.",
        true,
        true,
      );
    }
    if (referenceOnly) {
      lines.push(
        "Sipariş numarası için teşekkürler. Finans incelemesi için işlem tarihini ve tutarını da iletebilir misiniz? Kart bilgilerinizi yazmanıza gerek yok.",
      );
      const p = passage(rows, "paid", words);
      if (p) evidence.push({ id: p.id, quote: p.quote });
      return answer(
        "Müşteri çift çekim incelemesi için sipariş numarasını paylaştı.",
        "Tarih ve tutar ile iki ödeme kaydını kontrol edin.",
        true,
        !p,
      );
    }
    if (!concise && isDouble && !confirmedBoth.test(now))
      lines.push("İki çekim görünce endişelenmenizi anlıyorum.");
    const confirmed = confirmedBoth.test(q);
    if (!confirmed) {
      if (!add("double")) lines.push("İki kaydın da kesinleşip kesinleşmediğini kontrol edebilir misiniz?");
      if (!concise) add("pending");
    }
    const trace = passage(rows, "paid", words);
    if (confirmed && trace && /finans ekibi siparis numarasi islem tarihi ve tutar/.test(trace.body)) {
      evidence.push({ id: trace.id, quote: trace.quote });
      lines.push(
        "Bu durumda finans ekibinin iki işlemi karşılaştırması gerekir. " +
          (linked || ids.length
            ? "İşlem tarihini ve tutarını iletebilir misiniz?"
            : "Sipariş numarasını, işlem tarihini ve tutarı iletebilir misiniz?"),
      );
    } else if (trace && !concise) cite(trace);
    else if (confirmed)
      lines.push("İki ödeme de kesinleştiyse bir temsilcinin işlem kayıtlarını kontrol etmesi gerekir.");
    const supported = !!trace;
    lines.push("Kart numarası, CVV veya doğrulama kodu paylaşmayın.");
    return answer(
      confirmed
        ? "Müşteri her iki çekimin de kesinleştiğini belirtiyor."
        : "Aynı sipariş için iki işlem görünüyor. Provizyon durumu belirsiz.",
      "Finans ekibi iki işlem kaydını karşılaştırsın. Doğrulama olmadan iade sözü vermeyin.",
      true,
      !supported,
    );
  }
  if (isMissing) {
    if (searched.test(q) || referenceOnly) {
      const p = passage(rows, "locate", words);
      if (p) evidence.push({ id: p.id, quote: p.quote });
      if (referenceOnly)
        lines.push(
          "Numara için teşekkürler. Şimdi kargo firmasının teslimat kaydındaki alıcı bilgisinin doğrulanması gerekiyor.",
        );
      else if (searched.test(now))
        lines.push(
          "Kontrol ettiğiniz için teşekkürler. Bu durumda kargo firmasının teslimat kaydını incelemek gerekiyor.",
        );
      else lines.push("Sonraki adım, paketin kime ve nereye bırakıldığını kargo firmasından doğrulamak.");
      if (!referenceOnly && !linked && !ids.length) askOrder();
      return answer(
        "Müşteri çevresini kontrol etmesine rağmen pakete ulaşamadı.",
        "Teslimat kaydı incelemesi için kargo firmasıyla görüşün.",
        true,
        !p,
      );
    }
    if (!concise) lines.push("Paketin elinize ulaşmamasına üzüldüm.");
    if (!/bulamadim|sordum|baktim/.test(now)) add("missing");
    const found = add("locate");
    if (!found) askOrder();
    return answer(
      "Teslimat kaydıyla müşterinin beyanı uyuşmuyor.",
      "Kargo firmasından teslimat kaydını ve teslim alan kişiyi teyit edin.",
      true,
      !found,
    );
  }
  if (damaged) {
    if (referenceOnly) {
      lines.push("Sipariş numarası için teşekkürler.");
      const inspection = passage(rows, "inspection", words);
      if (inspection) {
        evidence.push({ id: inspection.id, quote: inspection.quote });
        lines.push("Hasarı değerlendirmek için ürünün ve kutunun fotoğraflarını da paylaşabilir misiniz?");
        add("mask");
      }
      return answer(
        "Hasarlı teslimat için sipariş numarası iletildi.",
        "Ürün ve ambalaj fotoğraflarıyla hasar kaydı açın.",
        true,
        !inspection,
      );
    }
    if (!concise) lines.push("Siparişinizin bu durumda ulaşmasına üzüldüm.");
    const found = add("damage");
    if (!found) askOrder();
    if (add("inspection")) add("mask");
    if (intent === returns && waiting.test(now)) add("returns");
    return answer(
      "Müşteri teslim aldığı üründe hasar veya eksiklik bildiriyor.",
      "Sipariş ve hasar kaydını doğrulayın. Talep edilen çözümü ekiple değerlendirin.",
      true,
      !found,
    );
  }
  if (intent === cancel && !declinesCancel.test(now)) {
    if (
      ifSent.test(now) ||
      /\b(kargoya verildi|yola cikti|kargoda|dagitimda|kargoya verilmis|kargoya cikti)\b/.test(now)
    ) {
      lines.push("Kargoya verilen bir sipariş için iptal garantisi veremiyorum.");
      add("returns");
      if (!ids.length && !linked) askOrder();
      return answer(
        "Müşteri paket yola çıktıysa seçeneklerini soruyor.",
        "Kargonun güncel durumunu teyit edin ve gerekiyorsa iade adımlarını paylaşın.",
        true,
        !evidence.length,
      );
    }
    if (referenceOnly && !linked) {
      lines.push("Numara için teşekkürler.");
      askOrder();
      if (!mismatch) lines.push("İptalden önce paketin yola çıkıp çıkmadığı kontrol edilmeli.");
      add("approval");
      return answer(
        "Müşteri iptal talebi için sipariş numarasını iletti.",
        "Sevkiyatı ve sipariş sahipliğini doğrulayın.",
        true,
        !evidence.length,
      );
    }
    if (late && !concise) lines.push("Bu kadar beklemek zorunda kalmanıza üzüldüm.");
    showOrder();
    if (shipped) {
      lines.push("Paket yola çıktığı için iptalin hâlâ mümkün olduğunu doğrulayamıyorum.");
      add("returns");
    } else {
      add("cancel");
      add("approval");
      if (!evidence.length) lines.push("İptal için önce siparişin sevkiyat durumunu doğrulamak gerekiyor.");
      if (shortTime) lines.push("İptal onayı için kesin bir süre veremiyorum.");
      if (!linked || mismatch) askOrder();
      else if (
        !referenceOnly &&
        !/\b(iptal (?:edin|etmek istiyorum|eder misiniz)|iptalini istiyorum)/.test(now)
      )
        lines.push("İptal talebinizin incelenmesini ister misiniz?");
    }
    if (money.test(q)) add("refund");
    return answer(
      late
        ? "Müşteri geciken siparişini iptal etmek istiyor."
        : "Sipariş için iptal koşulları veya iptal işlemi soruluyor.",
      shipped
        ? "Taşıyıcı durumunu kontrol edin ve iade seçeneklerini açıklayın."
        : "Sevkiyatı doğrulayın. İptal için müşterinin talebini ve ekip onayını kontrol edin.",
      true,
      !evidence.length,
    );
  }
  if (declinesCancel.test(now) && intent === delivery) lines.push("İptal istemediğinizi anlıyorum.");
  else if (declinesCancel.test(now) && !/\b(iade|degisim|adres|teslim|kargo|takip|fatura)/.test(now))
    return simple(
      "İptal istemediğinizi anlıyorum. Daha önce bir iptal talebi açtıysanız durumunu kontrol etmek için sipariş numaranız gerekiyor.",
      "Müşteri siparişinin iptal edilmesini istemiyor.",
      "İptal işlemi başlatmayın. Açık bir talep varsa kontrol edin.",
      true,
      status,
    );
  if (intent === returns || intent === refund) {
    if (
      intent === returns &&
      /\b(ucretsiz|kargo\w* (?:ucret|bedel|kim|bedava|parasi)|karsilar|kime ait)/.test(q)
    ) {
      const fee = rows.find(
        (p) => /\biade/.test(p.title + " " + p.body) && /\b(kargo ucret|ucretsiz|kargo bedel)/.test(p.body),
      );
      if (!cite(fee))
        lines.push(
          "İade kargosunun ücretini kimin karşılayacağına dair doğrulanmış bir bilgi bulamadım. Hangi ürünü iade edeceksiniz?",
        );
      return answer(
        "İade kargosunun ücreti soruluyor.",
        "Gönderim ve iade kargo ücretlerini ayrı kontrol edin.",
        !fee,
        !fee,
      );
    }
    if (intent === returns && /\b(sure(m|si)? (doldu|gecti|bitti)|gunu? gec(ti|eli)|gunu? asti)/.test(now)) {
      add("returns");
      lines.push("Süre aşıldıysa istisna olup olmadığını ayrıca kontrol etmek gerekir.");
      askOrder();
      return answer(
        "Müşteri iade süresini aştığını bildiriyor.",
        "Teslim tarihini doğrulayın ve istisna ihtimalini ekibe sorun.",
        true,
        !evidence.length,
      );
    }
    const both =
      (/\biade\b.{0,24}(?:edebil|etmek|suresi|gun|hak|kosul)|\bkac gun.{0,24}iade\b/.test(q) &&
        money.test(q)) ||
      (shortTime && intent === returns);
    const asksCode = /\b(?:kod|barkod)/.test(q);
    const asksSteps =
      /\b(nasil|nereden|baslat|yapmak|gonder|hangi adim)/.test(q) ||
      (/\biade etmek/.test(q) && !waiting.test(q));
    const procedure = asksSteps && /\b(iade\w* (?:nasil|yap|baslat|etmek)|nasil iade|iade adim)/.test(q);
    const wantsMoney = intent === refund || both || money.test(q);
    if (!wantsMoney || both || procedure) {
      if (!asksCode && (!asksSteps || (waiting.test(q) && !wantsMoney) || both)) add("returns");
      if (!shortTime && !asksCode && asksSteps) add("steps");
      if (
        !shortTime &&
        ((asksCode && !/\b(gorunm|bulam|yok|gelm)/.test(now)) ||
          (asksSteps && !wantsMoney && !concise && !asksCode))
      )
        add("code");
      if (asksCode && /\b(gorunm|bulam|yok|gelm)/.test(now)) add("codeMissing");
    }
    const refundFact = wantsMoney && add("refund");
    if (wantsMoney && !refundFact) lines.push("Tutarın hesabınıza ne zaman yansıyacağını doğrulayamıyorum.");
    const investigate =
      late ||
      /\b(yatmadi|yatmiyor|onaylandi mi|gelmedi|hesabima gecmedi|bulamiyorum|sure doldu|gecmesine)/.test(now);
    if (investigate) askOrder();
    const missingFact = !evidence.length || (wantsMoney && !refundFact) || (both && evidence.length < 2);
    return answer(
      both
        ? "Müşteri hem iade hakkının süresini hem ödemenin ne zaman döneceğini soruyor."
        : wantsMoney
          ? "Müşteri iade tutarının hesabına geçiş süresini soruyor."
          : asksCode
            ? "Müşterinin iade gönderim koduyla ilgili yardıma ihtiyacı var."
            : "İade süresi ve başvuru koşulları soruluyor.",
      investigate
        ? "Siparişi eşleştirin ve iadenin onay tarihini kontrol edin."
        : wantsMoney
          ? "İade başvurusu ile ödeme onayı tarihini ayırın."
          : "Teslim tarihini ve ürünün iade koşullarını doğrulayın.",
      investigate ||
        /\b(iade (?:etmek|yapmak) istiyorum|talep ac|iade baslat|iade edin|gorunmuyor)/.test(now),
      missingFact,
    );
  }
  if (intent === address) {
    showOrder();
    if (!shipped) add("address");
    if (!linked || shipped) add("addressSent");
    askOrder();
    if (!linked && !concise) lines.push("Tam adresinizi buraya yazmanıza gerek yok.");
    return answer(
      "Teslimat adresinde değişiklik isteniyor.",
      "Sevkiyat aşamasını doğrulayın. Adres değiştirmeden önce yetki kontrolü yapın.",
      true,
      !evidence.length,
    );
  }
  if (intent === delivery || intent === status || intent === postage) {
    if (referenceOnly && !linked) {
      lines.push("Numara için teşekkürler.");
      askOrder();
      if (!mismatch) lines.push("Canlı kargo hareketlerini bu bilgilerle göremiyorum.");
      return answer(
        "Sipariş numarası iletildi. Takip durumu henüz doğrulanmadı.",
        "Siparişi ve taşıyıcının son kaydını kontrol edin.",
        true,
        true,
      );
    }
    if (/\b(kayip|kaybol|goremiyor|gorunmuyor)/.test(q) && !tracking.test(q)) {
      showOrder();
      if (!referenceOnly && /\b(kayip|kaybol)/.test(now))
        lines.push(
          "Paketin kaybolduğunu doğrulayamıyorum. Önce kargo firmasındaki son hareketi kontrol etmek gerekiyor.",
        );
      else add("tracking");
      if (!linked) askOrder();
      return answer(
        "Müşteri paketin konumunu doğrulayamıyor.",
        "Kargo firmasının son hareket kaydını ve teslimat durumunu doğrulayın.",
        true,
        true,
      );
    }
    const cost = intent === postage || price.test(q);
    const whichCarrier =
      /\b(hangi (?:firma|kargo|tasiyici|sirket)|kim getir|hangi kurye|kargo sirketi ne|kargo firmasi ne)/.test(
        q,
      );
    if (whichCarrier) {
      if (cost) add("charge");
      const carrier = rows.find((p) =>
        /\b(kargo firmamiz|anlasmali kargo (?:sirketimiz|firmamiz)|kargo ile (?:gonder|teslim)|kargoyla calisiyoruz)/.test(
          p.body,
        ),
      );
      if (!cite(carrier))
        lines.push(
          "Bu gönderi için hangi kargo firmasıyla çalışıldığını doğrulayamıyorum. Siparişiniz yola çıktıysa firma adını takip bağlantısından kontrol edebilirsiniz.",
        );
      if (!carrier) add("tracking");
      return answer(
        "Kargo firmasının adı soruluyor.",
        "Gönderi kaydındaki taşıyıcıyı teyit edin.",
        !carrier,
        !carrier,
      );
    }
    const trace = tracking.test(q);
    const asksTime =
      shortTime || (waiting.test(q) && (!cost || /ne zaman|kac gun|kac saat|surer|suresi/.test(q)));
    const absentLink = trace && /\b(numara|link|kod|baglanti)/.test(q) && late;
    const personal =
      referenceOnly ||
      late ||
      (intent === status && !asksTime) ||
      /\b(nerede\b|nerde\b|numaram|paketim|takip kodum|takip numaram|kargom ne zaman|siparisim ne zaman|takip edem)/.test(
        q,
      );
    if (!concise && late && !absentLink) lines.push("Siparişinizin gecikmesine üzüldüm.");
    if (personal) showOrder();
    if (
      cost &&
      add("charge") &&
      /(?:kac (?:lira|para|tl)|ucret|bedel|masraf)/.test(now) &&
      !/ucretsiz|bedava/.test(now)
    )
      lines.push("Bu sınırın altındaki kargo bedelini ödeme ekranından kontrol edebilirsiniz.");
    if (/\btaksit/.test(q)) add("installment");
    if (trace && !shortTime) add("tracking");
    if (asksTime || (late && !trace) || (!personal && !trace && !cost)) {
      const dispatchQuestion = /\b(kargoya|gonderilir|yola cik|sevk)/.test(now);
      if (!shipped && !/kargoya verildikten/.test(q)) add("dispatch");
      if (!dispatchQuestion && !late) add("arrival");
    }
    if (personal) {
      if (!linked) askOrder();
      else if (late && !shipped) lines.push("Paketin ne zaman çıkacağı henüz net değil.");
    }
    if (/\bfatura/.test(q)) add("invoice");
    return answer(
      cost
        ? "Kargo ücreti ve ücretsiz gönderim koşulları soruluyor."
        : late
          ? "Müşteri geciken teslimat için güncel bilgi bekliyor."
          : trace
            ? "Kargo takibi için bilgi isteniyor."
            : "Siparişin sevkiyat veya teslimat süresi soruluyor.",
      personal
        ? "Siparişi eşleştirip son kargo hareketini kontrol edin."
        : "Genel süreleri paylaşın ve kesin teslim tarihi vermeyin.",
      personal && (!linked || late),
      !evidence.length && !linked,
    );
  }
  if (intent === invoice) {
    const company = /\b(kurumsal|vergi|sirket|firma|ticari)/.test(q);
    const notFound = late || /\b(yok|bulam|tekrar|yeniden|dusmedi|gorem|gelm)/.test(now);
    const found = add(company ? "corporate" : "invoice");
    if (!company && notFound) {
      lines.push("Gereksiz posta klasörünü de kontrol eder misiniz?");
      askOrder();
    }
    if (/\b(kargo|teslimat).{0,30}(?:kac gun|ne zaman)/.test(q)) add("dispatch");
    return answer(
      company
        ? "Kurumsal fatura için gereken bilgiler soruluyor."
        : notFound
          ? "Müşteri e-faturasına erişemiyor."
          : "E-faturanın teslim yöntemi soruluyor.",
      notFound
        ? "Faturanın oluşturulduğunu ve kayıtlı adrese iletildiğini doğrulayın."
        : "Fatura bilgilerinin siparişe uygunluğunu kontrol edin.",
      notFound,
      !found,
    );
  }
  if (intent === payment && !/hediye kart/.test(now)) {
    const failed = /\b(hata|basarisiz|red|ret|gecmiyor|olmuyor|yapam|vermiyor|onaylanm|yapilma|sorun)/.test(
      q,
    );
    const installment = /\btaksit/.test(q);
    const found = add(failed ? "failed" : installment ? "installment" : "payment");
    if (failed) {
      if (installment) add("installment");
      if (!concise)
        lines.push(
          "Sorun sürüyorsa kart bilgilerinizi paylaşmadan ekrandaki hata metnini iletebilir misiniz?",
        );
    }
    if (
      /\b(kapida|havale|eft|paypal|sanal kart)/.test(q) &&
      !/\b(kapida|havale|eft|paypal|sanal kart)/.test(fold(lines.join(" ")))
    ) {
      lines.push("Sorduğunuz seçeneğin geçerli olduğunu doğrulayamıyorum.");
      return answer(
        "Alternatif ödeme yöntemi soruluyor.",
        "Bu ödeme yönteminin geçerli olup olmadığını finans ekibiyle teyit edin.",
        true,
        true,
      );
    }
    return answer(
      failed
        ? "Müşteri ödeme sırasında hatayla karşılaşmış."
        : installment
          ? "Taksit koşulları soruluyor."
          : "Ödeme seçenekleri soruluyor.",
      failed
        ? "Ödeme kaydını kontrol edin. Kart bilgisi ya da doğrulama kodu istemeyin."
        : "İlgili ödeme koşullarını doğrulayın.",
      failed,
      !found,
    );
  }
  if (intent === warranty) {
    const care = /\b(bakim|temizle|silme)/.test(q);
    const service = /\b(servis|ariza|bozul|bozuk|calismiyor|yanmiyor|tamir|onarim|sorun)/.test(q);
    if ((!service && !care) || /garanti/.test(q)) add("guarantee");
    if (service) add("service");
    if (care) add("care");
    return answer(
      service ? "Ürünle ilgili teknik yardım gerekiyor." : "Garanti süresi soruluyor.",
      service
        ? "Model ve satın alma kaydını kontrol edip servis seçeneklerini değerlendirin."
        : "Ürün grubunu doğrulayın. Kapsam için ayrıca inceleme gerekebilir.",
      service,
      !evidence.length,
    );
  }
  if (intent === account) {
    const link = /\b(gelmedi|dusmedi|ulasmadi|baglanti|e posta|mail|spam)/.test(now);
    const known = add(link ? "linkMissing" : "reset");
    if (!link && !concise) add("linkMissing");
    lines.push("Şifrenizi veya doğrulama kodunuzu paylaşmayın.");
    return answer(
      "Müşteri hesabına erişmekte zorlanıyor.",
      "Güvenli parola yenileme adımını önerin. Erişim sorunu sürerse yetkili ekibe iletin.",
      link || !known,
      !known,
    );
  }
  if (intent === stock) {
    if (add("stock"))
      return answer(
        "Müşteri ürünün stok durumunu soruyor.",
        "Güncel stok ve satış tarihini doğrulayın.",
        true,
      );
    if (!concise && positive) lines.push("Ürünü beğenmenize sevindim.");
    lines.push(
      "Şu an için doğrulanmış bir stok tarihi göremiyorum. Model adını veya ürün bağlantısını paylaşabilir misiniz?",
    );
    return answer(
      "Stok veya yeniden satış tarihi soruluyor.",
      "Ürün varyantını öğrenip güncel stoğu satış ekibiyle kontrol edin.",
      true,
      true,
    );
  }
  if (intent === exchange) {
    const found = add("exchange");
    if (!found)
      lines.push(
        "Bu ürün için değişim koşullarını doğrulayamıyorum. Hangi ürünü ve hangi seçeneği istediğinizi yazabilir misiniz?",
      );
    if (!declinesReturn.test(now) && /\biade/.test(now)) add("returns");
    return answer(
      "Müşteri ürün değişimiyle ilgileniyor.",
      "Ürünü ve istenen varyantı doğrulayın. İade ve değişim koşullarını ayrı değerlendirin.",
      true,
      !found,
    );
  }
  if (intent === gift || /\bhediye kart/.test(now)) {
    const found = add("gift");
    if (!found)
      lines.push(
        "Hediye kartı koşullarını şu an doğrulayamıyorum. Kart satın almak mı, mevcut kartınızı kullanmak mı istiyorsunuz?",
      );
    return answer(
      "Hediye kartı hakkında destek isteniyor.",
      "Hediye kartı koşullarını satış ekibine sorun.",
      !found,
      !found,
    );
  }
  if (/\b(bakim|temizle|nasil sil|silebilir)/.test(q) && add("care"))
    return answer("Ürünün bakımı soruluyor.", "Bakım yönteminin ürünle uyumunu kontrol edin.", false, false);
  if (cite(custom(rows, q)))
    return answer(
      "Bilgi bankasında müşterinin sorusuyla eşleşen bir açıklama var.",
      "Yanıtı kaynak belgedeki koşullarla karşılaştırın.",
    );
  if (/\bhediye paket/.test(now))
    return simple(
      "Hediye paketi seçeneğini doğrulayamıyorum. Hangi ürün için sormuştunuz?",
      "Müşteri hediye paketi seçeneğini soruyor.",
      "Paketleme seçeneklerini satış ekibine sorun.",
    );
  if (intent === product)
    return simple(
      "Doğru ürünü kontrol edebilmem için model adını veya ürün bağlantısını paylaşabilir misiniz?",
      "Ürün bilgisi için ayrıntı gerekiyor.",
      "Modeli belirleyin ve ürün kataloğundan doğrulayın.",
    );
  return simple(
    frustrated
      ? "Yaşadığınız sorunu anlamak istiyorum. Hangi adımda ne olduğunu kısaca anlatabilir misiniz?"
      : "Hangi konuda yardımcı olabilirim? Bir siparişle ilgiliyse yaşadığınız durumu kısaca yazmanız yeterli.",
    "Talebi yanıtlamak için yeterli bilgi yok.",
    "Konu netleşene kadar işlem yapmayın. Gerekirse ilgili ekipten bilgi alın.",
    true,
    unknown,
  );
}
