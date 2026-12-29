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

// Normalize only the customer's query. Never edit an ID or evidence quote.
function spoken(text: string) {
  return fold(text)
    .replace(/\b(?:gozukmuy[o]?r?|gozukm[u]yor|gozukmuyo|gorunmuyo|gorunmuo)\b/g, "gorunmuyor")
    .replace(/\b(?:gozukuyo|gozukuyor|gorunuyo)\b/g, "gorunuyor")
    .replace(/\b(?:diyo|yaziyo|yazio)\b/g, "yaziyor")
    .replace(/\b(gelir|verildi|cikti|gorunuyor|gelcek|gelecek|olur|geldi|var|edildi)(?:mi|mu)\b/g, "$1 mi")
    .replace(/\b(kargoya) (?:verileli|vereli)\b/g, "$1 verildi")
    .replace(/\b(hazirlaniyo|hazirlanio)\b/g, "hazirlaniyor")
    .replace(/([a-z])\1{2,}/g, "$1")
    .replace(/\b(?:sipris|sipars|siparisimn|sipairis|siapris|siparisimmm)\w*/g, "siparisim")
    .replace(/\b(?:krgo|kagro|kargu|karog)/g, "kargo")
    .replace(/\biad[ai]\b|\biadee\b/g, "iade")
    .replace(/\b(?:almadim|almadimki|almadm)\b/g, "almadim")
    .replace(/\b(?:gelmedi|gelmedi ki|gelmedi ya|gelmedi hala|gelmdi|gelmedii|gelmiyo|gelmio)\b/g, "gelmedi")
    .replace(/\b(?:nasil|nasi|nasl)\b/g, "nasil")
    .replace(/\b(?:istiyom|istiorum|istiyorumki)\b/g, "istiyorum")
    .replace(/\b(?:nerde|nerd[eai]ki|nerdedir|nrd|neerde)\b/g, "nerede")
    .replace(/\b(?:e posta|eposta|e mail|email)\b/g, "e posta")
    .replace(/\b(?:tknk|tesekur|tesekkurler|tsk|tesekkur|tsekkur)\b/g, "tesekkur")
    .replace(/\b(?:telim|teslm|teslmi)\b/g, "teslim")
    .replace(/\b(?:iptl|iptall)\b/g, "iptal")
    .replace(/\b(?:odme|odmee|odemee)\b/g, "odeme")
    .replace(/\b(?:sifremi|sifrem|sfrem|sifremii|sifermi)\b/g, "sifrem")
    .replace(/\b(?:benim |bi |ya |abi )?bi sey sor(cam|ucam|acagim|abilirmiyim)\b/g, "bir sey soracagim")
    .replace(/\b(?:selamun aleykum|selamlar|sa|meraba|mrb|slm)\b/g, "merhaba");
}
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
  /\b(saat kac$|saatin kac|dunyanin en|hava nasil|hava durum|mac var|kiminle oyn|yarin yagmur|yemek tarif|siir yaz|futbol|mac skor|baskent|javascript|python|kod yaz|bulmaca|bitcoin|borsa|siyaset|cografya|fikra anlat|sark[iy]|ne pisir|dolar kac)/;
const delayed =
  /\b(gecik|gec kal|bekliyor|hala|kaybol|kayip|ulasma|gelmedi|gelmiyor|gonderilme(?!den)|verilme(?!den)|cikmadi|gun(dur|lerdir)|haftadir|aydir|kac gundur|ortada yok)/;
const damage = /\b(hasar|kiri[kld]|kiril|catla|ezil|ezik|defolu|ayipli|yirtil|parcalan|zarar gor)/;
const missing =
  /\b(teslim (edil|alindi|goru|etti|yaz)|teslimat tamam|teslim edildi|ulasti gorun).*?\b(ulasma|yok|gelmedi|almadim|bulam|kimse|gelme|almamis|bende degil|elime gecmedi|bana bir sey|al(a)?madi)|\b(ulasma|gelmedi|almadim|teslim almadim).*?\b(teslim (edil|goru)|teslimat tamam)/;
const twice =
  /^(?!.*(?:iki (?:kez|kere|defa)|2 kez) (?:odeme |kart |odemede )?(?:denedim|hata|basarisiz|reddedil|deneme)).*?(?:\b(mukerrer|iki (?:kez|defa|kere|tane|adet)|cift|ikinci (cek|tahsil|odeme)|fazladan|2 (?:kez|defa|kere|adet)|ust uste).{0,60}(?:cek|tahsil|oden|odem|para|yans|kes|borc)|\b(odeme|kart|hesab|tutar|para|tahsil).{0,60}(?:iki (?:kez|kere|defa|tane|adet)|2 (?:kez|defa|kere)|cift|mukerrer|fazladan|tekrar cek))/;
const money =
  /\b(para[mn]? (?:iade|geri|ne zaman|yatti|yatm|yatar|gelmedi|gecik|don)|ucret(?:im|in)? (?:iade|ne zaman|geri)|geri (?:odeme|odene|yatar)|(?:karti?ma|hesabi?ma|banka|tutar).{0,45}(?:yat|don|gelir|iade|aktar)|iade.{0,40}(?:yat|karti?ma|hesabi?ma|bankaya|aktar|onaylan)|geri alabilir|refund)/;
const negative =
  /\b(berbat|kotu|sinir|biktim|biktik|sikayet|rezalet|sorun|magdur|hata|yanlis|basarisiz|calismiyor|acilmiyor|kayip|olmadi|bozuk|bulamiyor|yapamiyor|asla|acil\b|rahatsiz|memnun degil|memnun kalmadim|inani[lm]|kesilmis|yeter artik|kafayi|olmad[iu]|istemiyorum bekle)/;
const appreciative = /\b(tesekkur|sag ol|sagol|eyvallah|cok sag|mersi|sorun cozuldu|hallettim|cozuldu)/;
const identity =
  /\b(sen (?:bir )?(?:bot|kimsin|nesin|insan|robot)|siz kimsiniz|yapay zeka misin|adin (?:ne|nedir)|kiminle (?:konus|gorus)|neler yapabili|ne ise yari|(?:bir )?(?:insan|bot|robot|yapay zeka|gercek bir insan) (?:misin|musun|misiniz|musunuz)|gercek misin)/;
const casual =
  /^(?:merhaba |selam )?(?:naber|nasil gidiyor|nasilsin|nasilsiniz|ne haber)(?: ya| dostum| abi)?$/;
const introduce = /^(?:mrb|merhaba|selam|iyi gunler) (?:ben |adim |ismim )[a-z]+(?: [a-z]+)?$/;
const greeting =
  /^(?:(?:merhaba\w*|selam\w*|selamun aleykum|gunaydin|iyi (?:gunler|aksamlar|sabahlar|geceler|calismalar)|kolay gelsin|hey|alo|slm|mrb|nasil[sı]?[in]*|orada misiniz|yardimci (?:olur|olabilir) misiniz|yardim istiyorum|bir sey soracagim|hi|hello)\s*)+$/;
const declinesCancel =
  /\b(iptal(?:i|ini)? (?:(?:etmek|yapmak) )?(?:istemi|etme\b|etmeye|degil|etmiyo|olmasin|etmeyin|gerek yok|vazgec|istemem)|iptalden vazgec|iptal talebimden vazgec|iptal(?:i|ini)? olmadan)/;
const declinesReturn =
  /\biade(?:yi|si)? (?:(?:etmek|yapmak) )?(?:istemi|etme\b|etmeye|degil|etmeyin|olmasin|gerek yok)/;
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

function chargeWithoutOrder(q: string) {
  return (
    /\b(?:odem\w* (?:yaptim|alindi|oldu|ceki|gecti)|(?:para|kart|tutar|hesab)\w* (?:para )?(?:ceki|cekt|cekmis|alin|gitti|dus|kesil|kesmis))/.test(
      q,
    ) && /\bsiparis\w*.{0,24}(?:olusma|yok|gorunm|bulam|gorem|gelme|basarisiz|onaylanm)/.test(q)
  );
}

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
  const q = spoken(query);
  if (needHuman.test(q) && !/istemiyorum (?:temsilci|insan)|temsilci (?:istemiyor|gerek yok)/.test(q))
    return person;
  if (greeting.test(q) || identity.test(q) || casual.test(q) || introduce.test(q)) return hello;
  if (
    /^(?:tamamdir|super|sorun kalmadi|artik oldu|oldu simdi|simdi oldu|tamam sagol|oldu tesekkur|iyi gunler dilerim|cozdum|elime ulasti|paketi buldum|sorun yok|tekrar tesekkur|tesekkurler|tamam cozdum)$/.test(
      q,
    )
  )
    return thanks;
  if (unrelated.test(q) || /hediye paket/.test(q)) return unknown;
  if (chargeWithoutOrder(q)) return payment;
  if (
    /\biptal (?:ettim|oldu|edildi|onaylandi)/.test(q) &&
    /\b(?:para|ucret|geri odeme|odemem|odemeyi|tutar|iade)/.test(q)
  )
    return refund;
  if (
    /\b(?:dagitimda|dagitima|kuryede|yola cikti|takipte|kargoda|teslimat subesi)/.test(q) &&
    !/\b(?:adres|iptal|iade|odeme|fatura|sifre|hasar|kiril|kayip|ucret|bedava)/.test(q)
  )
    return delivery;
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
  if (
    /\biade\w* (?:etmek|taleb|kod|sures|sart|kosul|edeb|nas[i]?l|yap\w*|baslat)/.test(q) &&
    !declinesReturn.test(q) &&
    !/\b(?:iptal|adres|degisim|odeme alam)/.test(q)
  )
    return returns;
  if (
    /\b(?:uygulamaya|sitemize|siteye|hesab\w*) (?:giremi|acilm|giris)|\b(?:sifre|parola|giris yap|login)/.test(
      q,
    ) &&
    !/\b(?:odeme|3d secure|kart)/.test(q)
  )
    return account;
  if (
    /\b(?:adresimi|adresi|adresim) (?:yanlis|guncell|duzelt|degis)|yanlis (?:teslimat )?adres/.test(q) &&
    !/fatura/.test(q)
  )
    return address;
  if (
    /\biadem\w* (?:henuz |hala |daha )?(?:alam|almad|yatm|gelm|yansi|ne zaman)|\b(?:param|parami|para|ucret|tutar)\b.*(?:yatm|alam|gelm|gecik|donm|iadem|geri al|yansima)|\biadem\w* (?:yat|hesab|gelm|donm|yansima|onay)/.test(
      q,
    ) &&
    !twice.test(q) &&
    !/\b(?:iade edebil|iptal|cekildi|kartimdan)/.test(q)
  )
    return refund;
  if (
    /\b(?:odeme|kart)\w*.{0,28}(?:basarisiz|redd|olmuyor|hata|gecmiyor|kabul etm|onaylanm|cekmiyor)/.test(q)
  )
    return payment;
  if (
    /\b(?:kargo|teslimat|gonderi).*(?:takip|gelir|hareket|link|bulam|gelm|ulasma|ne zaman)/.test(q) &&
    !/\b(?:hesap|sifre|iptal|iade|para|odeme|fatura|e fatura|adres|degisim|ucret|hasar|tak[s]it|bedava)/.test(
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
    .map((p) => ({
      p,
      weight: overlap(query, p.terms) + overlap(query, tokens(p.title)),
    }))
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
  return (text.replace(/\b\d{4,10}(?=\s*(?:tl\b|₺|lira|gün|taksit))/gi, "").match(reference) || [])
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
    .replace(/^Aynı sipariş için iki çekim görünüyorsa bankanızın uygulamasında /u, "Banka uygulamanızda ")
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
const stage =
  /\b(hazirlaniyor|paketleniyor|hazirlikta|dagitimda|dagitima cikti|yolda|kargoda|kargoya (?:verildi|verilmis|verilmedi)|sevk edildi|yola (?:cikti|cikmadi)|teslim edildi|kuryede|teslimat subesinde|teslim edilemedi|kabul edildi)/;
function statedStage(line: string) {
  // "Has it shipped?" and "If it shipped ..." are not evidence of dispatch.
  const match = [...line.matchAll(new RegExp(stage.source, "g"))].at(-1);
  if (!match || ifSent.test(line)) return;
  const after = line.slice(match.index! + match[0].length);
  if (/^(?:kten|ktan|ysa|yse|\s+(?:mi|mu|degil)\b)/.test(after)) return;
  return match[0];
}
const unsent =
  /\b(hazirlaniyor|paketleniyor|hazirlikta|kargoya verilmedi|kargoya verilmemis|yola cikmadi|yola cikmamis|bekliyor|daha cikmadi)/;
const continuing =
  /\b(zaten|orada da|benim (?:adim|ismim)|baska biri|farkli isim|tanimiyorum|ben degilim|baskasi|devam ediyor|hata verdi|beklemede|bekliyor|askida|bekleyen|bugun|dun|hala|yine|tekrar|bulamadi|gorunmu|goremiyo|gonderilmedi|olmadi|olmu[y]?o|yapamadi|hicbir|sonuc yok|acilmiyor|calismiyo|denedim|baktim|kontrol ettim|cozulmedi|ayni sorun|ayni hata|degismedi|baska ne|gelmedi|bende yok|bana ulasmadi|sordum|aldim|aradim|kesinles|provizyonda|spam|gereksiz|sonrasinda|ne yapayim|simdi ne|birinci|ikinci|digeri|ilkini|ikisi de|ikincisi|iki islem|gundur|is gunu oldu|hafta oldu|gun oldu|onaylandi|onaylanmadi|onaylanmis|kod yok|numaram yok|numarami bilmiyorum|numarami bulamiyorum)/;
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
  const now = spoken(text);
  const referenceOnly = isReference(text);
  const short = now.split(" ").length <= 15;
  const follow =
    referenceOnly ||
    (short &&
      (threadCue.test(now) ||
        searched.test(now) ||
        cart.test(now) ||
        ifSent.test(now) ||
        continuing.test(now) ||
        stage.test(now) ||
        /^(?:verilmedi|verildi|nerede|link|e posta|ama|biri |biri$|yok|denedim|olmad|gecti|dogru|aynen|olmuyor|hata|anlamadim|yani|neden|tamam da|nerden|yardim|kac|alici|komsum|kimse|dun|bugun|nasil|isim|o zaman|degil|bir de|kesin|ikis[i]|onay|bulamadi|var|bir tanesi|acik|internet|oldu|teslim|yola |takip)/.test(
          now,
        )));
  let intent = rank(text, predict);
  const context: string[] = [];
  let earlier = unknown;
  if (follow)
    for (const prev of [...turns].reverse()) {
      const n = spoken(prev);
      if (injection.test(n) || secret.test(prev) || unrelated.test(n) || identity.test(n)) break;
      if (isReference(prev)) continue;
      const explicit = cues.some(([, pattern]) => pattern.test(n));
      if (
        (searched.test(n) && !explicit) ||
        (stage.test(n) &&
          !/siparis|iptal|adres|iade|odeme|fatura/.test(n) &&
          !missing.test(n) &&
          !damage.test(n)) ||
        (continuing.test(n) && !explicit && !/gunlerdir bekliyorum/.test(n)) ||
        /^(?:evet |hayir )?(?:acik|tamam|anladim|olur|yok|verdiler|verildi|verilmedi|gecti|gonderdim|odeme tamam|calismiyor|gelmedi|tekrar deneyeyim|peki|bu kadar|almadim)$/.test(
          n,
        ) ||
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
  const sameJourney =
    follow &&
    !unrelated.test(now) &&
    !identity.test(now) &&
    ![person, thanks, hello].includes(intent) &&
    ((earlier === payment &&
      /\b(?:provizyon|kesinlesti|onaylandi|bekleyen|askida|internete acik|biri |acik|islem|beklemede|ikisi|cekildi|tekrar dene|odeme hatasi)/.test(
        now,
      ) &&
      !/\b(?:iade|fatura|iptal|kargo|adres)/.test(now)) ||
      (earlier === account &&
        /\b(?:baglanti|mail|spam|gereksiz|eposta|e posta|link|kod|calismiyor|denedim|hala|gelmedi|hata|olmuyor)/.test(
          now,
        ) &&
        !/\b(?:fatura|kargo|iade|odeme|adres|siparis)/.test(now)) ||
      (earlier === invoice &&
        /\b(?:mail|e posta|gereksiz|spam|gorem|hazirlaniyor|paketleniyor|kargo|gonderildi|yolda|yola cikti)/.test(
          now,
        ) &&
        !/\b(?:sifre|iade|iptal|takip|adres|nerede|degis|ucret|sure)/.test(now)) ||
      ([returns, refund].includes(earlier) &&
        /\b(?:iade )?(?:kod\w*|barkod|talep|onaylan|basvuru)/.test(now) &&
        !/\b(?:kargo tak[ip]*|sifre|odeme hata|giris|adres|iptal)/.test(now)) ||
      ([address, cancel, delivery, status].includes(earlier) &&
        (stage.test(now) ||
          ifSent.test(now) ||
          /^(?:henuz |hayir |evet |daha )?(?:verilmedi|verildi|cikti|cikmadi)\b/.test(now)) &&
        !/\b(?:fatura|iade|adres|iptal|odeme|sifre|ucret|taksit|garanti|hasar|kiril|kayip|nerede)/.test(
          now,
        ) &&
        !declinesCancel.test(now)));
  if (inherit || sameJourney) intent = earlier;
  if (shortTime && earlier === unknown && !unrelated.test(now) && !injection.test(fold(t.subject))) {
    const subject = rank(t.subject, predict);
    intent = cues.some(([label, re]) => label === subject && re.test(fold(t.subject))) ? subject : unknown;
  }
  if (earlier === delivery && /\b(ucret|bedel|fiyat|bedava)/.test(now) && !money.test(now)) intent = postage;
  if (
    earlier === returns &&
    (/\b(param|kartima|yatar|onayland|tutar|ucret)/.test(now) ||
      (inherit && context.some((n) => /onaylandi|onaylanmis/.test(n)) && /is gun/.test(now)))
  )
    intent = refund;
  return {
    text,
    now,
    query: inherit || sameJourney ? [...context, now].join(" ") : now,
    intent,
    referenceOnly,
    prior: turns,
    shortTime,
  };
}

export function plan(s: State, t: Ticket, agent: Agent, predict: Predict): NonNullable<Ticket["ai"]> {
  const { text, now, query: q, intent, referenceOnly, prior, shortTime } = resolve(t, predict);
  const privateChat = t.id === "private-preview";
  const interactive = privateChat || ("assistance" in t && t.assistance === "automatic");
  const lostParcel = [delivery, status].includes(intent) && /\b(kayip|kaybol)/.test(q);
  const isMissing =
    missing.test(q) ||
    (lostParcel && /\b(?:komsu|gorevli|danisma|apartman|teslim edildi)/.test(q) && searched.test(q));
  const noOrder = chargeWithoutOrder(q);
  const isDouble =
    (noOrder && confirmedBoth.test(q)) ||
    twice.test(q) ||
    /\b(?:iki|2) (?:tane |ayri )?(?:islem|tahsilat|cekim) gor|iki defa alinmis|\b(?:2|iki) defa.{0,15}(?:dus|git|alin)|\bpara\w* (?:iki|2) (?:kere|kez) (?:gitti|alindi)/.test(
      q,
    );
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
    const introduction = interactive && !named && intent !== hello ? "" : welcome;
    const draft = introduction + [...new Set(lines)].join(" ");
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
  function simple(draft: string, summary: string, next: string, handoff = false, label = intent) {
    lines.push(draft);
    return done(
      summary,
      next,
      handoff,
      handoff ? "low" : [unknown, product, gift].includes(label) ? "medium" : "high",
      label,
    );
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
      "İyiyim, teşekkür ederim. Siz nasılsınız? Bugün neye bakalım?",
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
      agent.tone === "formal"
        ? "Rica ederiz. İyi günler dileriz."
        : /cozuldu|oldu simdi|simdi oldu|cozdum|hallettim|paketi buldum/.test(now)
          ? "Sevindim! Başka bir şeye ihtiyacınız olursa buradayım."
          : "Rica ederim, iyi günler!",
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
      privateChat
        ? "Bu deneme ekranından bir temsilciye bağlanamıyorum. Müşteri sohbetini açıp temsilci isteyebilirsiniz."
        : prior.length
          ? "Bir temsilciyle görüşmek istediğinizi anlıyorum. Önceki mesajlarınız bu görüşmede mevcut, aynı bilgileri tekrar yazmanız gerekmiyor."
          : "Bir temsilciyle görüşmek istediğinizi anlıyorum. Hangi konuda destek almak istersiniz?",
      "Müşteri doğrudan bir temsilciyle görüşmek istiyor.",
      "Talebi uygun bir ekip üyesine atayın.",
      true,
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
  // A change of operation (e.g. tracking to cancellation) can still refer
  // to the same package. Do not reuse a stage past a new order or topic.
  let stated = statedStage(now);
  if (
    !stated &&
    !refs.length &&
    [cancel, address, status, delivery].includes(intent) &&
    !/baska siparis|diger siparis|yeni siparis/.test(now)
  ) {
    for (const raw of prior.slice(-3).reverse()) {
      const line = spoken(raw);
      if (
        orderRef(raw).length ||
        injection.test(line) ||
        secret.test(raw) ||
        ifSent.test(line) ||
        /fatura|iade|odeme|sifre|garanti|baska siparis|diger siparis|yeni siparis/.test(line)
      )
        break;
      stated = statedStage(line);
      if (stated) break;
    }
  }
  const preparing = !linked && !!stated && unsent.test(stated);
  const onTheWay =
    !linked &&
    !!stated &&
    !unsent.test(stated) &&
    /kargoda|dagitim|yola cikti|kargoya veril|yolda|sevk|kuryede/.test(stated);
  const noRef = /numara\w* (?:bilmiyorum|yok|hatirlamiyorum|bulam|gorem)/.test(now);
  const retry =
    /\b(?:zaten|denedim|kontrol ettim|baktim|yine|de yok|da yok|olmadi|sorun devam|hala olm|hala yok|tekrar denedim|yaptim|bulamadim|sordum|adimlari|yokmus|sonuc yok)/.test(
      now,
    );
  function tip(kind: Fact, prompt: string) {
    const p = passage(rows, kind, words);
    if (!p) return false;
    if (!evidence.some((e) => e.id === p.id && e.quote === p.quote))
      evidence.push({ id: p.id, quote: p.quote });
    lines.push(prompt);
    return true;
  }
  function askOrder() {
    if (!linked && !ids.length) {
      if (noRef) lines.push("Sipariş detayında ya da onay e-postasında sipariş numaranıza bakabilirsiniz.");
      else if (!interactive) lines.push("Sipariş numaranızı paylaşabilir misiniz?");
      else if (!stated && [cancel, delivery, status, address, invoice].includes(intent))
        lines.push("Sipariş detayında hangi durum yazıyor? Örneğin “Hazırlanıyor” ya da “Kargoda” gibi.");
    } else if (mismatch)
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
    const needsCheck = handoff || !!mismatch;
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
  if (noOrder && !isDouble) {
    const posted = /\b(?:kesinlesti|onaylandi|tamamlandi|kesinlesmis)\b(?! mi)/.test(now);
    if (posted)
      lines.push(
        "Ödeme kesinleşmişse yeniden denemeyin. İşlem saati ve tutarıyla ödeme kaydının kontrol edilmesi gerekir. Kart bilgilerinizi paylaşmayın.",
      );
    else if (/beklemede|provizyonda|bekliyor|askida|bekleyen/.test(now))
      lines.push(
        "İşlem beklemedeyken yeniden ödeme yapmayın. Kesinleşip kesinleşmediğini banka uygulamanızdan takip edin.",
      );
    else
      lines.push(
        "Tekrar ödeme yapmadan önce banka uygulamanızdaki hareketi kontrol edin. Beklemede mi, yoksa kesinleşmiş mi? Kart bilgilerinizi yazmayın.",
      );
    return done(
      "Ödeme görünmesine rağmen sipariş kaydı yok.",
      "Ödeme ile sipariş kaydını eşleştirin.",
      posted,
      "medium",
      payment,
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
    const pending =
      /\b(?:provizyon\w* (?:bekl|gorun)|provizyonda|bekleyen provizyon|beklemede|bekleyen islem|henuz kesinlesmedi|biri bekliyor|sadece biri kesin|digeri bekliyor)/.test(
        now,
      );
    if (pending && !confirmedBoth.test(now)) {
      if (add("pending"))
        lines.push(
          "Şimdilik yeniden ödeme yapmayın. Bekleyen tutar da kesinleşirse iki kaydın tarih ve tutarlarını karşılaştırın.",
        );
      if (!lines.length)
        lines.push(
          "İşlemlerin durumunu banka uygulamanızdan kontrol edin. İkisi de kesinleşmiş görünüyor mu?",
        );
      return answer(
        "İşlemlerden biri beklemede.",
        "İkinci hareket de kesinleşirse iki kaydı karşılaştırın.",
        false,
        !evidence.length,
      );
    }
    if (!concise && isDouble && !confirmedBoth.test(now))
      lines.push("İki kayıt görünce endişelenmeniz çok doğal.");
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
          (noOrder
            ? "Tekrar ödeme yapmayın. Sipariş görünmediği için iki işlemin tarih ve tutarını not edin."
            : linked || ids.length
              ? "İşlem tarihini ve tutarını iletebilir misiniz?"
              : "Sipariş numarasını, işlem tarihini ve tutarı iletebilir misiniz?"),
      );
    } else if (trace && !concise) {
      if (/finans ekibi siparis numarasi islem tarihi ve tutar/.test(trace.body))
        tip(
          "paid",
          "İkisi de kesinleştiyse finans ekibi sipariş numarası, tarih ve tutarla kayıtları karşılaştırabilir.",
        );
      else cite(trace);
    } else if (confirmed)
      lines.push("İki ödeme de kesinleştiyse bir temsilcinin işlem kayıtlarını kontrol etmesi gerekir.");
    const supported = !!trace;
    lines.push("Kart numarası, CVV veya doğrulama kodu paylaşmayın.");
    return answer(
      confirmed
        ? "Müşteri her iki çekimin de kesinleştiğini belirtiyor."
        : "Aynı sipariş için iki işlem görünüyor. Provizyon durumu belirsiz.",
      "Finans ekibi iki işlem kaydını karşılaştırsın. Doğrulama olmadan iade sözü vermeyin.",
      confirmed,
      !supported,
    );
  }
  if (isMissing) {
    if (
      searched.test(q) ||
      referenceOnly ||
      /farkli (?:bir )?isim|baskasinin|benim adim|tanimiyorum|tanimi[y]?o|baskasi|benim ismim/.test(now)
    ) {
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
      if (!referenceOnly && !linked && !ids.length) {
        if (privateChat)
          lines.push(
            "Gönderinin takip ekranında teslim alan bilgisinin göründüğü kısmı saklayın. İnceleme için sipariş numaranız yeterli, buraya açık adres yazmayın.",
          );
        else askOrder();
      }
      return answer(
        "Müşteri çevresini kontrol etmesine rağmen pakete ulaşamadı.",
        "Teslimat kaydı incelemesi için kargo firmasıyla görüşün.",
        true,
        !p,
      );
    }
    if (!concise) lines.push("Paketin nereye bırakıldığını anlamak için iki yere bakabiliriz.");
    if (!/bulamadim|sordum|baktim/.test(now)) add("missing");
    const found = !!evidence.length;
    if (!found) askOrder();
    else lines.push("Kayıtta sizin adınız mı yazıyor, yoksa farklı bir isim mi var?");
    return answer(
      "Teslimat kaydıyla müşterinin beyanı uyuşmuyor.",
      "Kargo firmasından teslimat kaydını ve teslim alan kişiyi teyit edin.",
      !found,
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
  // Resolve combined factual questions from the same public passages the
  // customer can open. Active problems above, especially payment and loss,
  // always take priority over policy lookups.
  if (interactive && !linked && !refs.length && !declinesReturn.test(now) && !declinesCancel.test(now)) {
    const previous = spoken(prior.at(-1) ?? "");
    const returning = /\biade|geri (?:ver|gonder)/.test(now);
    const wantsInvoice = /\b(?:e ?)?fatura/.test(now);
    const missingInvoice =
      wantsInvoice && /yok|kayip|bulam|kaybet|ulasam|gelmedi|gorem|faturasiz|nerede|nasil bul/.test(now);
    const related =
      (wantsInvoice && /\biade|hediye geldi/.test(previous)) ||
      (returning && /fatura|hediye geldi/.test(previous));
    const context = related ? previous + " " + now : now;
    const present =
      /hediye(?:si)? (?:olarak geldi|geldi|edil|gonderildi)|bana hediye|birisi almis|baskasi almis|hediyeydi|hediyeymis/.test(
        context,
      ) && !/hediye (?:kart|cek|paket)/.test(context);
    const returnInfo = passage(rows, "returns", words);
    const bill = passage(rows, "invoice", words);
    if (
      (missingInvoice || (returning && (present || (related && /fatura/.test(previous))))) &&
      (returning || (related && /\biade/.test(previous))) &&
      !/kurumsal|taksit|\d+ (?:gun|hafta)|para iade|iade ucret|iptal|kargo ucret/.test(now) &&
      returnInfo &&
      /fatura/.test(returnInfo.body) &&
      bill &&
      /kayitli e posta/.test(bill.body)
    ) {
      if (!returning && /faturasi ve orijinal ambalajiyla/.test(returnInfo.body))
        tip("returns", "İade için faturayı ve orijinal ambalajı hazırlamanız gerekiyor.");
      else cite(returnInfo);
      if (present) {
        tip(
          "invoice",
          "E-fatura, siparişi veren kişinin kayıtlı e-postasına gönderilir. Hediyeyi gönderen kişiden faturayı size iletmesini isteyebilirsiniz.",
        );
        if (
          /nasil|adim|baslat|kod|nereden/.test(now) &&
          passage(rows, "steps", words)?.body.includes("siparislerim")
        )
          tip(
            "steps",
            "İade talebini siparişin verildiği hesaptaki Siparişlerim sayfasından başlatabilirsiniz.",
          );
      } else {
        cite(bill);
        if (!/gereksiz|spam|kontrol ettim|baktim/.test(now))
          lines.push("Gelen kutusunda ve gereksiz postada “fatura” diye aratır mısınız?");
        else
          lines.push(
            "Orada da yoksa fatura gönderim kaydının kontrol edilmesi gerekiyor. Buraya e-posta adresinizi yazmayın.",
          );
      }
      return answer(
        "Müşteri iade için faturaya ulaşmak istiyor.",
        "Faturaya erişemezse gönderim kaydını kontrol edin.",
      );
    }
    if (
      !late &&
      !frustrated &&
      !/\d|iptal|iade kod|kapida|kurumsal|degisim|hediye|kargo ucret|iade kargo|yola cikti|gonderdim|odeme hatasi|hasar|sifre|stok|kaybet|yok|onaylan|talebim/.test(
        now,
      ) &&
      (text.includes("?") || /\b(?:ayrica|bir de|bide|ve|hem|peki)\b/.test(now))
    ) {
      const lookups: Fact[][] = [];
      if (returning && /iade (?:sart|kosul|sures|hak|edebil)|kac gun.*iade|iade.*kac gun/.test(now))
        lookups.push(["returns"]);
      if (wantsInvoice) lookups.push(["invoice"]);
      if (/\btaksit/.test(now)) lookups.push(["installment"]);
      if (/\badres.*(?:degistir|duzelt|guncelle)/.test(now) && !/fatura adres|e posta adres/.test(now))
        lookups.push(["address", "addressSent"]);
      if (/\b(?:lamba|aydinlatma|avize)/.test(now) && /garanti/.test(now)) lookups.push(["guarantee"]);
      if (/kargoya (?:ne zaman|kac gun|ver|cik)|ne zaman kargoya/.test(now)) lookups.push(["dispatch"]);
      else if (
        /(?:kargo|siparis|teslimat).{0,20}(?:ne zaman (?:gel|ulas|teslim)|kac (?:is )?gun)|teslimat suresi/.test(
          now,
        )
      )
        lookups.push(["dispatch", "arrival"]);
      if (lookups.length >= 2 && lookups.length <= 3 && !money.test(now)) {
        const passages = lookups.flat().map((f) => passage(rows, f, words));
        if (passages.every(Boolean)) {
          passages.forEach(cite);
          return answer(
            "Müşteri birkaç mağaza koşulunu birlikte soruyor.",
            "İlgili koşulları kaynaklarıyla açıklayın.",
          );
        }
      }
    }
  }
  if (intent === cancel && !declinesCancel.test(now)) {
    if (
      onTheWay ||
      ifSent.test(now) ||
      /\b(kargoya verildi|yola cikti|kargoda|dagitimda|kargoya verilmis|kargoya cikti)\b/.test(now)
    ) {
      lines.push("Kargoya verilen bir sipariş için iptal garantisi veremiyorum.");
      add("returns");
      if (!ifSent.test(now) && !ids.length && !linked) askOrder();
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
      if (preparing && !linked) lines.push("Kargoya çıkmasını beklemeden talebinizi iletin.");
      else if (
        linked &&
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
      late ||
        !!linked ||
        referenceOnly ||
        /iptal (?:edin|etmek isti|eder|et\b)|iptalini isti|iptal tale[bp]i/.test(now),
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
      /\b(nasil|nereden|baslat|yapmak|ne yap|gonder|hangi adim|iade(?:sini|yi)? istiyorum)/.test(q) ||
      (/\biade etmek/.test(q) && !waiting.test(q));
    const procedure = asksSteps && /\b(iade\w* (?:nasil|yap|baslat|etmek)|nasil iade|iade adim)/.test(q);
    const wantsMoney = intent === refund || both || money.test(q);
    if (!wantsMoney || both || procedure) {
      if (!asksCode && (!asksSteps || (waiting.test(q) && !wantsMoney) || both)) add("returns");
      if (!shortTime && !asksCode && asksSteps) add("steps");
      if (
        !shortTime &&
        ((asksCode && !/\b(gorunm|bulam|yok|gelm|alama|almadi|olusturama|cikmadi|ulasmadi)/.test(now)) ||
          (asksSteps && !wantsMoney && !concise && !asksCode))
      )
        add("code");
      if (asksCode && /\b(gorunm|bulam|yok|gelm|alama|almadi|olusturama|cikmadi|ulasmadi)/.test(now)) {
        if (!retry) add("steps");
        add("codeMissing");
        if (!retry && !/talep.*olu[sş]turdu/.test(now))
          lines.push("Sipariş detayında iade talebi görünüyor mu?");
      }
    }
    const refundFact = wantsMoney && add("refund");
    if (wantsMoney && !refundFact) lines.push("Tutarın hesabınıza ne zaman yansıyacağını doğrulayamıyorum.");
    const investigate =
      late ||
      /\b(yatmadi|yatmiyor|onaylandi mi|gelmedi|almadim|alamadim|hesabima gecmedi|bulamiyorum|sure doldu|gecmesine)/.test(
        now,
      );
    const approval =
      /\bonaylan(?:di|mis|ali)\b/.test(q) && !/onaylanmadi|onaylandi mi|onaylanmis mi/.test(now);
    const since = now.match(/\b(\d{1,3}) is gun/);
    const maxDays = evidence
      .find((e) => /onaylanan iadelerin/i.test(fold(e.quote)))
      ?.quote.match(/\d+[–-](\d+) iş gün/);
    const overdue = !!since && !!maxDays && Number(since[1]) > Number(maxDays[1]) && approval;
    if (overdue)
      lines.push(
        "Onayın üzerinden " +
          since[1] +
          " iş günü geçtiyse beklenen süre aşılmış. İade onayını ve ödeme hareketini karşılaştırmak gerekiyor. Kart bilgilerinizi paylaşmayın.",
      );
    else if (approval && since && maxDays)
      lines.push(
        Number(since[1]) === Number(maxDays[1])
          ? "Bugün bu sürenin son günü. Yarın hâlâ görünmüyorsa iade kaydını kontrol etmek gerekir."
          : "Söylediğiniz süre henüz bu aralıkta. Onay tarihinden itibaren " +
              maxDays[1] +
              " iş günü geçmesine rağmen tutar yansımazsa ödeme kaydı kontrol edilmeli.",
      );
    else if (wantsMoney && approval && !since) lines.push("Onaydan bu yana kaç iş günü geçti?");
    else if (wantsMoney && /onaylanmadi|sadece gonderdim|yalnizca gonderdim/.test(now))
      lines.push(
        "Geri ödeme süresi ürünü kargoya verdiğiniz gün başlamıyor. Önce talebin onaylanması gerekiyor.",
      );
    if (investigate && wantsMoney && !approval && !/onaylan|sadece gonderdim|yalnizca gonderdim/.test(now))
      lines.push("İade talebiniz onaylandı mı, yoksa yalnızca ürünü geri mi gönderdiniz?");
    else if (investigate && !asksCode && (!wantsMoney || overdue)) askOrder();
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
      overdue ||
        (retry && asksCode) ||
        /\b(talep ac|iademi baslat|iade edin|iade yapin|geri odeme yapin)/.test(now),
      missingFact,
    );
  }
  if (intent === address) {
    showOrder();
    if (!shipped && !onTheWay) add("address");
    if ((!linked && !preparing) || shipped) add("addressSent");
    if (!onTheWay && !shipped) askOrder();
    if (!linked && !concise) lines.push("Tam adresinizi buraya yazmanıza gerek yok.");
    return answer(
      "Teslimat adresinde değişiklik isteniyor.",
      "Sevkiyat aşamasını doğrulayın. Adres değiştirmeden önce yetki kontrolü yapın.",
      !onTheWay &&
        !shipped &&
        (!!linked ||
          preparing ||
          /adres\w* (?:degistir[in]*\b|yanlis|hatali|duzelt)|degistirmek istiyorum/.test(now)),
      !evidence.length,
    );
  }
  if (intent === delivery || intent === status || intent === postage) {
    if (referenceOnly && !linked) {
      lines.push("Numara için teşekkürler.");
      askOrder();
      if (!mismatch) {
        lines.push("Bu ekrandan canlı takip kaydına erişemiyorum.");
        add("tracking");
        lines.push("Takipte gördüğünüz son hareketi yazarsanız ne anlama geldiğine bakalım.");
      }
      return answer(
        "Sipariş numarası iletildi. Takip durumu henüz doğrulanmadı.",
        "Siparişi ve taşıyıcının son kaydını kontrol edin.",
        !!mismatch || late,
        true,
      );
    }
    if (lostParcel && !stated && !linked && !retry && !referenceOnly) {
      if (/kaybol|galiba|sanirim/.test(now)) lines.push("Paketin kaybolduğunu doğrulayamıyorum.");
      else add("tracking");
      lines.push("Takipte “Teslim edildi” mi yazıyor, yoksa paket bir süredir aynı yerde mi bekliyor?");
      return answer("Müşteri paketini bulamıyor.", "Önce son kargo hareketini netleştirin.");
    }
    if (/\b(kayip|kaybol|goremiyor|gorunmuyor)/.test(q) && !tracking.test(q) && !stated) {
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
    const exactArrival =
      /\b(kacta|saat kac|yetisir|kesin gelir)|\b(bugun|yarin|bu aksam|aksama|bu hafta).{0,20}(?:gelir|gelicek|gelecek|ulasir|teslim edili|teslim olur|elimde olur|elime gec|alabilir)|(?:gelir mi|gelir|ulasir mi|elime gecer mi) (?:bugun|yarin)/.test(
        now,
      );
    if (!linked && !price.test(now) && /dagitim|kuryede/.test(stated || "")) {
      lines.push(
        exactArrival
          ? /bugun|bu aksam/.test(now)
            ? "Dağıtıma çıktıysa bugün gelebilir, ancak kesin saat ya da gün söyleyemem."
            : "Dağıtıma çıktıysa son aşamada. Yine de kesin teslim zamanı veremiyorum."
          : "Dağıtıma çıktıysa paketiniz son teslimat aşamasında.",
      );
      if (!exactArrival || !prior.length)
        lines.push("En güncel bilgiyi kargo firmasının takip ekranında görebilirsiniz.");
      if (/baglanti|link|nereden/.test(now)) add("tracking");
      return answer(
        "Müşteri gönderinin dağıtımda olduğunu belirtiyor.",
        "Tahmini gün ile kesin teslimatı ayırın.",
      );
    }
    if (!linked && stated === "teslim edildi" && !price.test(now)) {
      lines.push("Takipte teslim edildi yazıyor. Paketi siz mi aldınız, yoksa henüz bulamadınız mı?");
      return answer(
        "Müşteri teslimat kaydını bildirdi.",
        "Önce paketin müşteriye ulaşıp ulaşmadığını kontrol edin.",
      );
    }
    if (
      !linked &&
      (preparing ||
        onTheWay ||
        /^(?:henuz |hayir |evet |daha )?(?:verildi|verilmedi|yola cikti|cikmadi)\b/.test(now)) &&
      !price.test(now)
    ) {
      const started = onTheWay || /^(?:evet )?verildi\b/.test(now);
      const rule = passage(rows, started ? "arrival" : "dispatch", words);
      const limit = rule?.quote.match(/\d+[–-](\d+) iş gün/);
      const elapsed = [...q.matchAll(/\b(\d{1,3}) is gun/g)].at(-1);
      const overdue =
        limit && elapsed ? Number(elapsed[1]) > Number(limit[1]) : /haftadir|bir hafta|iki hafta/.test(q);
      if (started) {
        if (exactArrival) lines.push("Kesin teslim gününü buradan göremiyorum.");
        add("arrival");
        if (tracking.test(now)) add("tracking");
      } else {
        if (!elapsed) lines.push("Hazırlık aşamasında takip bağlantısının gelmemesi normal.");
        add("dispatch");
        if (!overdue && tracking.test(now)) add("tracking");
      }
      if (overdue)
        lines.push(
          (elapsed && limit ? "Verdiğiniz süre bu aralığı aşıyor. " : "") +
            "Sipariş numaranız ve son hareket tarihiyle gönderinin nerede beklediğini kontrol etmek gerekiyor.",
        );
      else if (limit && elapsed) lines.push("Söylediğiniz süreye göre henüz gecikme görünmüyor.");
      else if (limit && /\d+ gun/.test(now))
        lines.push("Süreyi hesaplarken hafta sonlarını ve resmî tatilleri saymayın.");
      else if (!/\d+ (?:is )?gun/.test(now))
        lines.push(
          started ? "Son hareketten bu yana kaç iş günü geçti?" : "Siparişi vereli kaç iş günü oldu?",
        );
      return answer(
        started ? "Müşteri siparişinin yola çıktığını belirtiyor." : "Müşteri hazırlık aşamasında bekliyor.",
        "Son hareket tarihini ve kargo süresini karşılaştırın.",
        overdue,
        !evidence.length,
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
        false,
        false,
      );
    }
    if (late && /^(?:peki )?(?:simdi )?(?:ne yap|nasil|nereden|sonra)/.test(now)) {
      add("tracking");
      lines.push(
        "E-postada mağaza adıyla arama yapın. Bağlantı varsa son hareketin tarihine, yoksa sipariş detayındaki duruma bakın. Orada ne yazıyor?",
      );
      return answer(
        "Müşteri gecikme durumunda ne yapacağını soruyor.",
        "Önce gönderinin aşamasını netleştirin.",
      );
    }
    if (exactArrival && !cost) {
      lines.push("Kesin teslim gününü veya saatini buradan göremiyorum.");
      add("arrival");
      add("tracking");
      if (!stated && !linked) lines.push("Takip ekranında son olarak ne yazıyor?");
      return answer("Teslimat için net bir gün veya saat soruluyor.", "Kesin teslim tarihi vermeyin.");
    }
    const trace = tracking.test(q);
    const asksTime =
      shortTime || (waiting.test(q) && (!cost || /ne zaman|kac gun|kac saat|surer|suresi/.test(q)));
    const absentLink =
      trace && /\b(numara|link|kod|baglanti)/.test(q) && (late || /yok|gorem|bulam/.test(now));
    const personal =
      referenceOnly ||
      absentLink ||
      /\b(kargoya verildi mi|yola cikti mi|teslim edildi mi)/.test(now) ||
      late ||
      (intent === status && !asksTime) ||
      /\b(nerede\b|nerde\b|numaram|paketim|takip kodum|takip numaram|kargom ne zaman|siparisim ne zaman|takip edem)/.test(
        q,
      );
    if (!concise && late && !absentLink)
      lines.push(
        /(?:bir|1) haftadir/.test(now)
          ? "Bir hafta beklemek uzun, gönderinin hangi aşamada olduğuna bakalım."
          : "Kargonuzdan haber alamamak can sıkıcı.",
      );
    if (personal) showOrder();
    if (
      cost &&
      add("charge") &&
      /(?:kac (?:lira|para|tl)|ucret|bedel|masraf)/.test(now) &&
      !/ucretsiz|bedava/.test(now)
    )
      lines.push("Bu sınırın altındaki kargo bedelini ödeme ekranından kontrol edebilirsiniz.");
    if (/\btaksit/.test(q)) add("installment");
    if ((trace && !shortTime) || /kargoya verildi mi|yola cikti mi/.test(now)) add("tracking");
    if (absentLink && !retry)
      lines.push(
        "Gereksiz posta klasörünüze de bakın. Henüz kargoya verilmediyse bağlantı oluşmamış olabilir.",
      );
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
      personal && (retry || /kayip|aydir/.test(now) || (!!linked && late)),
      !evidence.length && !linked,
    );
  }
  if (intent === invoice) {
    const company = /\b(kurumsal|vergi|sirket|firma|ticari)/.test(q);
    const notFound = late || /\b(yok|bulam|tekrar|yeniden|dusmedi|gorem|gelm)/.test(now);
    const previous = prior.at(-1);
    if (!company && notFound && (/\biade/.test(now) || (previous && rank(previous, predict) === returns))) {
      const rule = passage(rows, "returns", words);
      if (rule && /faturasi ve orijinal ambalajiyla/.test(rule.body))
        tip("returns", "İade için faturayı ve orijinal ambalajı hazırlamanız gerekiyor.");
      add("invoice");
      lines.push("Gelen kutusunda ve gereksiz postada “fatura” diye aratır mısınız?");
      return answer(
        "Müşteri iade için faturasını bulamıyor.",
        "Faturaya erişemezse gönderim kaydını kontrol edin.",
        false,
        !evidence.length,
      );
    }
    const found = add(company ? "corporate" : "invoice");
    if (!company && notFound) {
      if (!retry && !preparing)
        lines.push("Posta kutusunda “fatura” diye aratıp gereksiz posta klasörüne de bakar mısınız?");
      else if (!preparing)
        lines.push(
          "Orada da yoksa faturanın hangi adrese gönderildiği kontrol edilmeli. Buraya e-posta adresinizi yazmanıza gerek yok.",
        );
      if (!shipped && !onTheWay) askOrder();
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
      notFound && retry,
      !found,
    );
  }
  if (intent === payment && !/hediye kart/.test(now)) {
    const failed = /\b(hata|basarisiz|red|ret|gecmiyor|olmuyor|yapam|vermiyor|onaylanm|yapilma|sorun)/.test(
      q,
    );
    const installment = /\btaksit/.test(q);
    const enabled = /\bacik\b/.test(q) || retry;
    const persistent = /\b(?:devam ediyor|yine|tekrar denedim|hala ayni|hala reddediliyor)/.test(now);
    if (failed && persistent) {
      lines.push(
        "Aynı hatayı tekrar alıyorsanız yeni bir çekim olmaması için tekrar denemeyin. Ödeme ekranında yazan hata ve işlem saatiyle kontrol isteyebilirsiniz. Kart bilgilerinizi paylaşmayın.",
      );
      return answer(
        "Müşteri ilk kontrolden sonra da ödeme yapamıyor.",
        "İşlem saatini ve banka yanıtını inceleyin.",
        true,
      );
    }
    const found =
      failed && enabled
        ? tip(
            "failed",
            "Kartınız internet alışverişine açıksa önce banka uygulamanızda bu sipariş için bir çekim veya bekleyen işlem görünüyor mu diye bakın. Bir kayıt varsa tekrar ödeme yapmayın.",
          )
        : add(failed ? "failed" : installment ? "installment" : "payment");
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
      false,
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
    const link = /\b(gelm|dusmedi|ulasmadi|baglanti|e posta|mail|spam|link)/.test(now);
    const triedSpam =
      /gereksiz|spam|orada da yok/.test(now) && /yok|baktim|aradim|bulamadim|kontrol ettim/.test(now);
    const expired = /(?:baglanti|link).*?(?:calism|acilm|acam|gecersiz|suresi|doldu)/.test(now);
    const known = triedSpam || expired ? add("reset") : add(link ? "linkMissing" : "reset");
    if (triedSpam || expired)
      lines.push(
        "Kayıt olurken kullandığınız adresi kontrol edip yeni bir bağlantı isteyin. Birkaç e-posta geldiyse yalnızca en sonuncuyu açın.",
      );
    else if (!link && !concise) lines.push("E-posta gelmezse gereksiz posta klasörünü de kontrol edin.");
    lines.push("Şifrenizi veya doğrulama kodunuzu paylaşmayın.");
    return answer(
      "Müşteri hesabına erişmekte zorlanıyor.",
      "Güvenli parola yenileme adımını önerin. Erişim sorunu sürerse yetkili ekibe iletin.",
      !known || (retry && /tekrar|yeniden|yine/.test(now)),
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
      false,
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
      !!linked || /degis[iş]m (?:yapin|baslat|istiyorum)|degistirin/.test(now),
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
      false,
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
      ? "Can sıkıcı bir durum olmuş. Nerede takıldınız? Ödeme sırasında mı, yoksa siparişi verdikten sonra mı?"
      : prior.length
        ? "Biraz daha açar mısınız? Ekranda gördüğünüz son mesajı kişisel bilgi eklemeden yazabilirsiniz."
        : "Neye bakalım? Kargo, iade ya da ödeme konusunda aklınıza takılanı yazabilirsiniz.",
    "Talebi yanıtlamak için yeterli bilgi yok.",
    "Konu netleşene kadar işlem yapmayın. Gerekirse ilgili ekipten bilgi alın.",
    false,
    unknown,
  );
}
