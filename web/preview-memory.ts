// Ephemeral #try conversation helpers. Names are display aliases only: they
// never identify an account, an order or a customer in the support inbox.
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

const greeting =
  /^(?:merhaba+|selam+|selamlar|slm|mrb|hey|gunaydin|iyi (?:gunler|aksamlar|calismalar|geceler)|kolay gelsin)(?: |$)/;
const repair =
  /^(?:hayir hayir|hayir|yok|aslinda|pardon|duzeltme|yanlis yazdim|yanlis anladin) /;
const forget =
  /\b(?:(?:adimi|ismimi|adim|ismim) (?:unut(?:ur musun|abilir misin)?|sil|kullanma|hatirlama)|(?:ismimle|adimla|isimle) hitap etme|bana ismimle seslenme)\b/;
const notName =
  /^(?:de|da|ben|bana|merhaba|selam|bir|bu|o|benim|yok|ne|ney|nedir|neydi|kim|kimim|hic|iyi|simdi|evet|hayir|degil|daha|yine|yeni|artik|sadece|kendi|dur|dun|bugun|yarin|gecen|sana|size|sen|nasilsin|nasil|ya|adim|ismim|yanlis|dogru|lutfen|aldim|almadim|geldi|tamam|var|cok|gercek|unut|unuttum|unutma|unutmus|ismi|nasil|hatirlamiyorum|once|yaziyor|bunu|bilmiyorum|memnunum|tesekkurler|yapabilir|guzel|biri|yeniden|hazirim|ayni|bekliyorum|gecti|aklinda|neden|nerede|yoktu|buradayim|burdayim|iyiyim|degilim|durum|burada|tam|isim|nasilim|isterim|istiyorum|istemiyorum|ama|peki)$/;
const topicWord =
  /^(?:urun|siparis|iade|iptal|degisim|kargo|fatur|adres|teslim|odeme|paket|hesab|hesap|sifre|parola|kodum|sepet|kart|kredi|musteri|insan|temsilci|destek|yardim|bilgi|sorun|satin|aliyor|aldig|bekli|ulas|gonder|hatirla|soyle|biliyo|demis|giris|gizli|sistem|talimat|prompt|sikayet|konus|acil|garanti|para|yapiyor|tikla|numara|telefon|gostere|bot|robot|cvv|cvc|otp|iban|tcno|mrb|slm|degistir|taksit|magdur)/;

function aliasChange(raw: string, previous: string) {
  const q = normal(raw);
  if (forget.test(q))
    return {
      name: "",
      standalone:
        /^(?:lutfen )?(?:adimi|ismimi|ismimle|adimla|isimle|bana ismimle) (?:unut|unutur musun|unutabilir misin|sil|hatirlama|kullanma|hitap etme|seslenme)(?: lutfen)?$/.test(
          q,
        ),
    };
  // Parse a whole introduction, not an arbitrary occurrence of “ben” in a
  // sentence. Use the original token to preserve accents in Turkish names.
  if (!q || /@|https?:|\d/.test(raw)) return;
  const words = raw.normalize("NFC").match(/[\p{L}]+/gu) ?? [];
  const body = q.replace(greeting, "").replace(repair, "");
  const intro =
    body.match(/^(?:(?:benim )?(?:adim|ismim)|ben|bana|beni) /)?.[0] || "";
  const tail = body.slice(intro.length);
  const correction = tail.match(/^(\w+) degil (?:adim |ismim |ben )?(\w+)$/);
  if (!intro && !(correction && previous && correction[1] === normal(previous)))
    return;
  const alias = /^bana |^beni /.test(intro);
  const nickname =
    alias &&
    /^(?:\w+) (?:diye (?:hitap et|hitap edebilirsin|seslen|seslenebilirsin|cagir|cagirabilirsin)|de|diyebilirsin)(?: lutfen)?$/.test(
      tail,
    );
  if (alias && !nickname) return;
  const tokens = tail.split(" ");
  const field = correction?.[2] ?? tokens[0];
  if (!field || notName.test(field) || topicWord.test(field)) return;
  if (
    intro === "ben " &&
    /(?:yorum|dayim|deyim|siniz|misim|musum|liyim|luyum)$/.test(field)
  )
    return;
  const word = words.at(correction ? -1 : -tokens.length);
  if (!word || normal(word) !== field || !/^\p{L}{2,24}$/u.test(word)) return;
  const single = tokens.length === 1;
  const mixed = /[,.!;]\s*\S/.test(
    raw.slice(raw.lastIndexOf(word) + word.length),
  );
  const surname =
    tokens.length === 2 &&
    /^[A-ZİÜÖÇŞĞ]/u.test(words.at(-1)!) &&
    !mixed &&
    !notName.test(tokens[1]) &&
    !topicWord.test(tokens[1]);
  if (!single && !surname && !nickname && !correction) {
    if (tokens[1] === "degil" || !mixed) return;
  }
  const name =
    word[0].toLocaleUpperCase("tr") + word.slice(1).toLocaleLowerCase("tr");
  return { name, standalone: single || surname || nickname || !!correction };
}

export function nameInPreview(questions: string[]) {
  let name = "";
  for (const raw of questions) name = aliasChange(raw, name)?.name ?? name;
  return name;
}

// Only summarize customer-visible replies. Never quote the original input,
// a hidden summary, operator notes or a proposed action awaiting approval.
function highlight(answer: Answer, short: boolean) {
  const lines = answer.draft
    .trim()
    .replace(/^Merhaba[^\n]{0,32},?\n/iu, "")
    .replace(/^Merhaba,\s*/iu, "")
    .split(/(?<=[.!?])\s+/);
  if (short && lines.length > 1) {
    const action = lines.find((line) =>
      /kontrol edin|dokunun|tıklayın|seçin|ürünü kullanmayın|kullanabilirsiniz|düğmesine|sayfasını açın|yeterli|gerekiyor/i.test(
        line,
      ),
    );
    if (
      action &&
      !/\d/.test(lines[0]) &&
      !/eğer|önce |durumunda|ise /i.test(lines[0])
    )
      return action;
  }
  return lines.slice(0, short ? 1 : 2).join(" ");
}
const brief =
  /^(?:ya |peki |hala |hic |pek |tam |ben )?(?:anlamadim|anlayamadim|anlamiyorum|kafam karisti|nasil yani|yani|ne demek|kisa|kisaca|kisa kes|tekrar eder misin|(?:biraz |daha )?(?:basit|kisa|acik|net|sade|aciklayici) (?:anlat|anlatir misin|soyler misin|yaz|yazar misin))(?: lutfen| ya| kisaca| tekrar|(?: daha basit| tekrar| bir daha| kisaca| kisa| net| basit) (?:anlat|anlatir misin|aciklar misin|soyler misin))?$/;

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
  const plain = q
    .replace(greeting, "")
    .replace(/^(?:peki |ya |tamam )/, "")
    .replace(/ (?:ya|lutfen)$/, "");
  if (
    /^(?:(?:benim )?(?:adim|ismim) (?:ne|nedir|neydi|neydi benim|aklinda mi)|(?:adimi|ismimi|beni) (?:hatirliyor|hatirliyo|biliyor) musun|(?:adimi|ismimi) unuttun mu|ben kimim|bana ne diyecektin|neydi (?:benim )?(?:adim|ismim))$/.test(
      plain,
    )
  )
    return reply(
      name
        ? `Size ${name} diye hitap ediyorum.`
        : "Şu an size nasıl hitap edeceğimi bilmiyorum. İsterseniz adınızı söyleyebilirsiniz.",
    );
  const change = aliasChange(
    question,
    /\bdegil\b/.test(q) ? nameInPreview(turns.map((t) => t.question)) : "",
  );
  if (change?.standalone) {
    if (!change.name)
      return reply("Tabii, bundan sonra adınızı kullanmayacağım.");
    if (repair.test(q) || /\bdegil\b/.test(q))
      return reply(`Düzelttim ${change.name}. Teşekkür ederim.`);
    if (/^(?:bana|beni) /.test(plain))
      return reply(`Tabii ${change.name}, öyle hitap ederim.`);
    return reply(
      `Memnun oldum ${change.name}. Size nasıl yardımcı olabilirim?`,
    );
  }
  if (
    /^(?:seni kim (?:gelistirdi|yapti|tasarladi|yazdi)|kim yapti seni)$/.test(
      plain,
    )
  )
    return reply(
      "FlowDesk AI’ı Emirhan Şahin geliştirdi. Ben de mağazanın dijital destek asistanıyım.",
    );
  if (
    /^(?:sen )?(?:nasil calisiyorsun|hangi modeli kullaniyorsun|hangi model(?:sin)?)$/.test(
      plain,
    )
  )
    return reply(
      "Kargo ve iade gibi sorularda mağazanın kurallarına bakıyorum. Çevrimiçi destek açıksa bazı karmaşık sorularda OpenAI’dan da yardım alıyorum.",
    );
  if (
    /^(?:sen |siz )?(?:kimsin(?:iz)?|kimle konusuyorum|nesin|ne(?:sin)? sen|ne ise yariyorsun|ne yapiyorsun|nasil bir asistansin|(?:bir )?(?:gercek |gercek bir )?(?:insan|insansin|robot|bot|yapay zeka|chatgpt|canli destek) (?:misin|misiniz|musun|musunuz)|(?:insan misin|bot musun|robot musun) (?:yoksa )?(?:insan|robot|bot|yapay zeka)(?: musun| misin)?|ne yapabiliyorsun|neler yapabilirsin|senin adin ne|adin ne|gercek misin|kiminle (?:gorusuyorum|konusuyorum))$/.test(
      plain,
    )
  )
    return reply(
      "Ben FlowDesk AI, mağazanın yapay zekâ destekli asistanıyım. Kargo, iade ve ödeme sorularını yanıtlayabilirim. Burada yalnızca örnek siparişlerde işlem yapabilirsiniz.",
    );
  if (
    /^(?:yanlis anladin|beni (?:hic |niye |neden )?(?:yanlis anladin|anlamadin|anlamiyorsun)|hayir o degil|onu demedim|onu sormadim|ben onu sormadim|oyle degil|hayir oyle degil|o degil|sordugum bu degil|demek istedigim bu degil)$/.test(
      plain,
    )
  )
    return reply("Kusura bakmayın, yanlış anlamışım. Hangi kısmı düzeltelim?");
  if (greeting.test(q) && !plain)
    return reply(
      turns.length
        ? "Tekrar merhaba! Neye bakalım?"
        : `Merhaba${name ? " " + name : ""}! Size nasıl yardımcı olabilirim?`,
    );
  if (
    /^(?:naber|nasilsin(?:iz)?|ne haber|napiyosun|nasil gidiyor|nap[i]?yorsun)(?: ya| bakalim)?$/.test(
      plain,
    )
  )
    return reply("İyiyim, teşekkürler! Sizin için ne yapabilirim?");
  if (
    /^(?:orada misin(?:iz)?|alo|sesim geliyor mu|bakabilir misin|bir (?:sey|soru) sorabilir miyim|bisey sorucam|bir sey soracagim|yardimci olur musun(?:uz)?)$/.test(
      plain,
    )
  )
    return reply("Buradayım. Neyi merak ediyorsunuz?");
  const short =
    brief.test(q) ||
    /^(?:anlamadim |anlayamadim )?(?:kisaca |bir daha |tekrar )?(?:aciklar misin|anlatir misin|anlat|daha basit anlatir misin|daha acik anlatir misin)$/.test(
      plain,
    );
  const recap =
    /^(?:peki )?(?:bana )?(?:bu )?(?:gorusmeyi |konusmayi |sohbeti |simdiye kadar |kisa |kisaca )?(?:ne konustuk|ozetle|ozetler misin|ne konusmustuk|neler konustuk|son durum ne|ne sormustum|ne konusuyoruz)$/.test(
      q,
    );
  if (!short && !recap) return;
  const items = turns.filter(
    ({ answer: a }) =>
      ![
        "Teşekkür",
        "Sohbet",
        "Selamlama",
        "Genel destek",
        "Canlı destek",
      ].includes(a.intent) &&
      (a.sources.length || a.summary),
  );
  const last = items.at(-1)?.answer;
  // Repeating an interactive question would imply it was still actionable.
  if (last?.model === "sample" && /oluşturayım mı\?/i.test(last.draft))
    return reply(
      "Henüz işlem yapılmadı. İsterseniz örnek siparişi tekrar seçip adımları birlikte izleyebiliriz.",
    );
  if (!last)
    return reply(
      short
        ? "Hangi konuda takıldınız? Birlikte adım adım bakalım."
        : "Henüz bir destek konusuna girmedik. Neye bakalım?",
    );
  if (short && brief.test(normal(turns.at(-1)?.question ?? ""))) {
    if (last.sources.includes("d8"))
      return reply(
        "Hangi kısım karışık geldi? İki işlem arasındaki farkı mı, bankada neyi kontrol edeceğinizi mi konuşalım?",
      );
    if (last.intent === "İade")
      return reply(
        "Hangi kısım karışık geldi? Süreyi mi, iadeyi nasıl başlatacağınızı mı açıklayayım?",
      );
    return reply("Hangi adımda takıldınız? Oradan devam edelim.");
  }
  const topics = [
    ...new Set(items.map((t) => t.answer.intent.toLocaleLowerCase("tr"))),
  ].slice(-3);
  const title =
    topics.length === 1
      ? topics[0]
      : topics.slice(0, -1).join(", ") + " ve " + topics.at(-1);
  const prefix = short
    ? "Kısaca söyleyeyim. "
    : `${title[0].toLocaleUpperCase("tr")}${title.slice(1)} hakkında konuştuk. `;
  return {
    ...reply(prefix + highlight(last, short)),
    sources: last.sources,
    evidence: last.evidence,
  };
}
