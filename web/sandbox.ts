// Browser-only adapter for the portable demo. No network or account credentials.
import { quantify } from "./calculations";
import { predict } from "./intent";
import { plan } from "./dialogue";
import seed from "../backend/seed.json";
import type { Sandbox } from "./components/client";
import type {
  Agent,
  Article,
  Command,
  Member,
  Message,
  Rule,
  State,
  Ticket,
} from "./types";

type Snapshot = {
  version?: number;
  selected: string;
  spaces: State[];
  reminders: Record<string, string>;
};
const key = "flowdesk.portable.v1";
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const uid = () =>
  globalThis.crypto?.randomUUID?.() ||
  Date.now().toString(36) + Math.random().toString(36).slice(2);
const now = () => new Date().toISOString();
let memory: Snapshot | undefined;

function fresh(): Snapshot {
  const main = copy(seed) as State;
  main.mode = "offline";
  const messages = main.tickets.flatMap((t) => t.messages);
  const offset =
    Date.now() - Math.max(...messages.map((m) => Date.parse(m.at)));
  const shift = (iso: string) =>
    new Date(Date.parse(iso) + offset).toISOString();
  messages.forEach((m) => (m.at = shift(m.at)));
  main.articles.forEach((a) => (a.updatedAt = shift(a.updatedAt)));
  for (const t of main.tickets) {
    if (
      t.status !== "resolved" &&
      t.messages.findLast((m) => m.from !== "note")?.from === "customer"
    )
      draft(main, t);
    else delete t.ai;
  }
  const second: State = {
    ...copy(main),
    workspace: main.workspaces[1],
    members: [copy(main.me)],
    tickets: [],
    articles: [],
    agents: [],
    rules: [],
    usage: { calls: 0, tokens: 0, cost: 0 },
  };
  return {
    version: 2,
    selected: main.workspace.id,
    spaces: [main, second],
    reminders: {},
  };
}

function read(): Snapshot {
  if (memory) return copy(memory);
  try {
    const stored: Snapshot = JSON.parse(localStorage.getItem(key) || "null");
    if (
      stored?.spaces?.some(
        (s) => s.workspace.id === stored.selected && s.mode === "offline",
      )
    ) {
      if (!stored.version) {
        const nova = stored.spaces.find((s) => s.workspace.id === "nova");
        if (nova) {
          for (const article of seed.articles.slice(6))
            if (
              !nova.articles.some(
                (a) => a.id === article.id || a.title === article.title,
              )
            )
              nova.articles.push(copy(article));
          const usage = { ...nova.usage };
          for (const t of nova.tickets)
            if (
              t.ai?.model === "local" &&
              t.status !== "resolved" &&
              t.messages.findLast((m) => m.from !== "note")?.from === "customer"
            )
              draft(nova, t);
          nova.usage = usage;
        }
        stored.version = 2;
      }
      return stored;
    }
  } catch {
    /* Some viewers block local storage. Keep this session in memory. */
  }
  return fresh();
}

function save(snapshot: Snapshot): State {
  const state = snapshot.spaces.find(
    (s) => s.workspace.id === snapshot.selected,
  );
  if (!state) throw Error("Çalışma alanı bulunamadı.");
  // There is no background worker in a single HTML file. Evaluate overdue reminders on access.
  for (const t of state.tickets) {
    const latest = t.messages.findLast((m) => m.from !== "note");
    if (
      t.status === "resolved" ||
      latest?.from !== "customer" ||
      Date.now() - Date.parse(latest.at) < 86_400_000
    )
      continue;
    for (const rule of state.rules.filter(
      (r) => r.enabled && r.trigger === "idle",
    )) {
      const scope = [snapshot.selected, t.id, rule.id].join(":");
      if (snapshot.reminders[scope] !== latest.id) {
        applyRule(t, rule);
        snapshot.reminders[scope] = latest.id;
      }
    }
  }
  memory = copy(snapshot);
  try {
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    /* Session remains usable. */
  }
  return state;
}

function text(value: unknown, max = 120) {
  if (typeof value !== "string" || !value.trim() || value.includes("\0"))
    throw Error("Lütfen zorunlu alanları doldurun.");
  if (value.trim().length > max)
    throw Error(
      "En fazla " + max.toLocaleString("tr") + " karakter girebilirsiniz.",
    );
  return value.trim();
}
function address(value: unknown) {
  const email = text(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw Error("Geçerli bir e-posta adresi girin.");
  return email;
}
function field<T extends string>(value: unknown, options: readonly T[]): T {
  const item = options.find((x) => x === value);
  if (!item) throw Error("Geçerli bir seçenek belirleyin.");
  return item;
}
function find<T extends { id: string }>(rows: T[], id: unknown): T {
  const record = rows.find((x) => x.id === id);
  if (!record) throw Error("Kayıt bulunamadı.");
  return record;
}
function upsert<T extends { id: string }>(
  rows: T[],
  item: T,
  existing: unknown,
) {
  if (existing) Object.assign(find(rows, existing), item);
  else rows.unshift(item);
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function assistant(s: State, t: Ticket) {
  return [t.department, "Tümü"]
    .map((d) => s.agents.find((a) => a.department === d && a.enabled))
    .find(Boolean);
}
export function draft(s: State, t: Ticket) {
  const agent = assistant(s, t);
  if (!agent || !t.messages.some((m) => m.from === "customer")) {
    delete t.ai;
    return;
  }
  t.ai = quantify(s, t, plan(s, t, agent, predict));
  s.usage.calls++;
}

function applyRule(t: Ticket, r: Rule) {
  if (r.action === "assign") t.department = r.value;
  else if (r.action === "priority") {
    if (t.priority !== "urgent")
      t.priority = r.value === "urgent" ? "urgent" : "high";
  } else if (!t.tasks.some((j) => j.title === r.value && !j.done))
    t.tasks.push({ id: uid(), done: false, title: r.value });
}
function trigger(s: State, t: Ticket, event: Rule["trigger"]) {
  for (const r of s.rules)
    if (r.enabled && r.trigger === event) applyRule(t, r);
}

// Only the customer simulator opts in. Suggestions for manually created
// tickets, private notes and server-backed sessions always stay private.
function assist(s: State, t: Ticket, input: string) {
  if (t.assistance !== "automatic") return;
  const ai = t.ai;
  const agent = assistant(s, t);
  const q = fold(input);
  if (
    !agent ||
    !ai ||
    ai.intent === "Canlı destek" ||
    /^(?:lutfen )?(?:canli destek|insan|musteri temsilcisi|temsilci|yetkili|bir insan)(?: lutfen)?$/.test(
      q,
    )
  ) {
    t.assistance = "requested";
    return;
  }

  // Only the bundled public policies are cleared for automatic delivery.
  // Operator-authored notes, revised policies and drafts never become public
  // just because someone added a phrase to the knowledge base.
  const trusted =
    ai.model === "local" &&
    ai.sources.every((id) => {
      const current = s.articles.find((a) => a.id === id);
      return (
        !!current &&
        seed.articles.some(
          (a) =>
            a.id === id && a.body === current.body && a.title === current.title,
        )
      );
    });
  let reply = "";
  let review = false;
  if (!trusted) {
    reply =
      "Bu konuda yeni bir bilgi var. Paylaşmadan önce bir temsilcinin doğrulaması gerekiyor.";
    review = true;
  } else if (!ai.handoff && ai.confidence !== "low") {
    reply = ai.draft;
    ai.sent = true;
  } else {
    // Questions are safe to clarify, but do not publish an unapproved draft.
    const previous = t.messages.findLast((m) => m.automated);
    const hasReference = /(?:^|\s)(?:[a-z]{1,5} )?\d{4,10}(?: |$)/.test(q);
    if (ai.sources.includes("d8")) {
      if (
        /kesinles(?:ti|mis)|ikisi de cekil|iki odeme de|provizyonda degil/.test(
          q,
        ) ||
        hasReference
      ) {
        reply =
          "İki işlemi karşılaştırmak gerekiyor. Sipariş numarası, işlem tarihi ve tutarı yeterli. Kart bilgilerinizi paylaşmayın.";
        review = true;
      } else if (/bekliyor|provizyonda|askida/.test(q)) {
        reply =
          "Bekleyen provizyon ikinci bir kesin ödeme anlamına gelmeyebilir. Aynı sipariş için tekrar ödeme yapmayın. İki işlem de kesinleşirse buradan yazabilirsiniz.";
      } else {
        reply =
          "Banka uygulamanızda iki işlem de kesinleşmiş mi, yoksa biri bekleyen provizyonda mı? Kart numaranızı veya doğrulama kodunuzu yazmayın.";
      }
    } else if (ai.sources.includes("d9")) {
      review =
        hasReference ||
        /baktim|sordum|kontrol ettim|bulamadim|kimse almamis|isim|tanimiyorum|baskasi/.test(
          q,
        );
      reply = review
        ? "Paket hâlâ yoksa taşıyıcının teslim kaydına bakılması gerekiyor. Görüşmeniz ve yazdıklarınız paneldeki temsilciye görünüyor."
        : "Teslimat kaydında kimin adı yazıyor? Bina görevlisine bırakılmış olabilir. Önce bunu kontrol edelim.";
    } else if (ai.sources.includes("d10")) {
      reply =
        "Geçmiş olsun. Ürünü kullanmayın, ambalajı saklayın. İnceleme için ürün ve kutunun fotoğraflarını adres etiketi görünmeyecek şekilde hazırlayabilirsiniz.";
      review = true;
    } else if (ai.intent === "Sipariş iptali") {
      review =
        hasReference ||
        /iptal (edin|eder|etmek isti|et\b|istiyorum)|iptalini isti/.test(q);
      if (review) {
        reply =
          "İptal için önce gönderi durumunun kontrol edilmesi gerekiyor. Henüz siparişinizde bir değişiklik yapılmadı.";
      } else if (
        ai.sources.includes("d1") &&
        /verilmedi|cikmadi|hazirlaniyor/.test(q)
      ) {
        reply =
          "Paket henüz yola çıkmadıysa iptal talebinde bulunabilirsiniz. İptal ancak onaydan sonra gerçekleşir. İnceleme isterseniz örnek sipariş numaranızı yazabilirsiniz.";
      } else if (
        ai.sources.includes("d1") &&
        /verildi|kargoda|yolda|dagitimda|yola cikti/.test(q)
      ) {
        reply =
          "Yola çıkan bir paketin iptal edilebileceğini doğrulayamıyorum. Teslimattan sonra iade seçeneğine bakalım mı?";
      } else {
        reply =
          "Sipariş detayında hâlâ hazırlanıyor mu yazıyor, yoksa paket yola çıkmış mı? İptal seçeneği bu aşamaya bağlı.";
      }
    } else if (ai.intent === "Teslimat adresi") {
      review =
        hasReference ||
        /degistir(?:in|mek istiyorum)|kargoya verilmedi/.test(q);
      reply =
        "Tam adresinizi buraya yazmayın. " +
        (review
          ? "Adres değişikliği için önce gönderi durumunun doğrulanması gerekiyor."
          : "Paket henüz hazırlanıyor mu, yoksa kargoya verildi mi?");
    } else if (ai.intent === "Kargo takibi" || ai.intent === "Sipariş durumu") {
      review = hasReference;
      reply = review
        ? "Buradan canlı gönderi kaydını açamıyorum. Numaranızı tekrar yazmanıza gerek yok."
        : "Sipariş sayfasında hangi aşamayı görüyorsunuz? Hazırlanıyor, kargoya verildi veya teslim edildi gibi bir durum yazması yeterli.";
    } else if (ai.intent === "Ücret iadesi") {
      review =
        hasReference ||
        /yatmadi|yansimadi|gecmedi|onaylandi|is gun|geri odeme yap/.test(q);
      reply = review
        ? "Geri ödemenin hangi aşamada olduğunu doğrulamak gerekiyor. Kart bilgilerinizi paylaşmayın."
        : "İade talebiniz onaylandı mı, yoksa ürünü henüz kargoya mı verdiniz?";
    } else if (ai.intent === "İade") {
      review =
        hasReference ||
        /kod.*(?:yok|gorunmu|gelmedi)|istisna|iademi baslat|iade edin|iade yapin/.test(
          q,
        );
      reply = review
        ? "İade kaydının kontrol edilmesi gerekiyor. İşlemi burada tamamlayamıyorum."
        : "Ürünü kaç gün önce teslim aldınız? Sürenin içinde olup olmadığını birlikte kontrol edelim.";
    } else if (ai.intent === "Hesap erişimi") {
      review = /spam|gereksiz|denedim|yine olmadi/.test(q);
      reply = review
        ? "Hesabınıza neden erişemediğinizi buradan göremiyorum. Parolanızı ve doğrulama kodunu paylaşmayın."
        : "Şifre yenileme mesajı hiç gelmedi mi, yoksa bağlantı açılmıyor mu? Parolanızı burada paylaşmayın.";
    } else if (
      ai.intent === "Stok bilgisi" ||
      ai.intent === "Ürün bilgisi" ||
      ai.intent === "Ürün değişimi"
    ) {
      reply =
        "Hangi ürün için soruyorsunuz? Modelini ve varsa istediğiniz seçeneği yazmanız yeterli.";
    } else if (ai.intent === "Fatura") {
      review =
        hasReference ||
        /kontrol ettim|kargoya verildi|teslim aldim|spam|gereksiz/.test(q);
      reply = review
        ? "Faturanın gönderildiği adresi ve gönderim kaydını kontrol etmek gerekiyor. E-posta adresinizi tekrar yazmanıza gerek yok."
        : "Sipariş henüz hazırlanıyor mu, yoksa kargoya verilmiş mi?";
    } else if (ai.intent === "Hediye kartı") {
      reply =
        "Hediye kartı satın almak mı istiyorsunuz, elinizdeki kartı kullanırken mi sorun yaşadınız? Kartın kodunu yazmanıza gerek yok.";
    } else if (ai.intent === "Garanti") {
      reply =
        "Ürünün modeli nedir ve nasıl bir sorun yaşıyorsunuz? Ürünü açmadan veya sökmeden kısaca anlatmanız yeterli.";
    } else if (ai.intent === "Ödeme") {
      reply =
        "Ödeme ekranındaki hata mesajı neydi? Kart bilgisi veya doğrulama kodu yazmadan paylaşabilirsiniz.";
    } else {
      reply =
        "Hangi adımda takıldınız? Sipariş, teslimat, iade veya ödeme hakkında kısa bir ayrıntıyla başlayabiliriz.";
    }
    if (previous?.body === reply) {
      reply =
        "Bu noktada aynı soruyu tekrar sormayayım. Görüşmeyi temsilci panelinden incelemek gerekiyor.";
      review = true;
    }
  }
  t.messages.push({
    id: uid(),
    at: now(),
    from: "agent",
    automated: true,
    author: agent.name,
    body: reply,
  });
  if (review) t.assistance = "requested";
  else {
    t.status = "pending";
    t.unread = false;
  }
}

function append(
  s: State,
  t: Ticket,
  from: Message["from"],
  body: string,
  isNew = false,
) {
  t.messages.push({
    id: uid(),
    from,
    body,
    at: now(),
    ...(from === "customer" ? {} : { author: s.me.name }),
  });
  if (from === "customer") {
    t.status = "open";
    t.unread = true;
    if (isNew) trigger(s, t, "new");
    if (t.priority === "urgent") trigger(s, t, "urgent");
    draft(s, t);
    if (t.ai?.sentiment === "Olumsuz") trigger(s, t, "negative");
    if (t.priority === "urgent") trigger(s, t, "urgent");
    assist(s, t, body);
  } else if (from === "agent") {
    if (t.assistance) t.assistance = "human";
    t.status = "pending";
    t.unread = false;
    delete t.ai;
  }
  s.tickets = [t, ...s.tickets.filter((row) => row.id !== t.id)];
}

function edit(s: State, c: Command) {
  if (c.type === "new") {
    const id = String(
      Math.max(1000, ...s.tickets.map((t) => Number(t.id) || 0)) + 1,
    );
    const t: Ticket = {
      id,
      name: text(c.name),
      email: address(c.email),
      subject: text(c.subject, 250),
      channel: field(c.channel, ["Web", "WhatsApp", "Instagram", "E-posta"]),
      status: "open",
      priority: "normal",
      department: s.departments[0],
      assignee: "",
      unread: true,
      messages: [],
      tasks: [],
    };
    if (c.assistance === "automatic" && t.channel === "Web")
      t.assistance = "automatic";
    append(s, t, "customer", text(c.body, 6000), true);
    return;
  }
  if (c.type === "representative") {
    const t = find(s.tickets, c.id);
    if (t.assistance !== "automatic") return;
    t.assistance = "requested";
    t.status = "open";
    t.unread = true;
    // Preserve the supporting evidence from the request rather than
    // re-analyzing the button label as an unrelated support question.
    t.messages.push({
      id: uid(),
      at: now(),
      from: "customer",
      body: "Bir temsilciyle görüşmek istiyorum.",
    });
    s.tickets = [t, ...s.tickets.filter((row) => row.id !== t.id)];
    return;
  }
  if (["message", "analyze", "task", "toggle", "update"].includes(c.type)) {
    const t = find(s.tickets, c.id);
    if (c.type === "message")
      append(
        s,
        t,
        field(c.from, ["customer", "agent", "note"]),
        text(c.body, 6000),
      );
    if (c.type === "analyze") {
      draft(s, t);
      if (!t.ai) throw Error("Bu departman için etkin bir asistan yok.");
    }
    if (c.type === "task")
      t.tasks.push({ id: uid(), title: text(c.title, 250), done: false });
    if (c.type === "toggle") {
      const task = find(t.tasks, c.taskId);
      task.done = !task.done;
    }
    if (c.type === "update") {
      const wasUrgent = t.priority === "urgent";
      if (c.priority != null)
        t.priority = field(c.priority, ["normal", "high", "urgent"]);
      if (c.status != null)
        t.status = field(c.status, ["open", "pending", "resolved"]);
      if (c.assignee != null)
        t.assignee = c.assignee === "" ? "" : find(s.members, c.assignee).id;
      if (c.department != null)
        t.department = field(c.department, s.departments);
      if (typeof c.unread === "boolean") t.unread = c.unread;
      if (t.priority === "urgent" && !wasUrgent) trigger(s, t, "urgent");
    }
    return;
  }
  if (s.me.role !== "admin")
    throw Error("Bu işlem için yönetici yetkisi gerekir.");
  const id = typeof c.id === "string" && c.id ? c.id : uid();
  switch (c.type) {
    case "department": {
      const name = text(c.name, 60);
      if ([...s.departments, "Tümü"].some((d) => fold(d) === fold(name)))
        throw Error("Bu departman adı kullanılıyor.");
      s.departments.push(name);
      break;
    }
    case "article":
    case "removeArticle": {
      if (c.type === "article")
        upsert<Article>(
          s.articles,
          {
            id,
            title: text(c.title, 250),
            body: text(c.body, 100000),
            updatedAt: now(),
          },
          c.id,
        );
      else {
        find(s.articles, id);
        s.articles = s.articles.filter((x) => x.id !== id);
      }
      for (const t of s.tickets) if (t.ai?.sources.includes(id)) delete t.ai;
      break;
    }
    case "rule": {
      const action = field(c.action, ["assign", "priority", "task"]);
      const value =
        action === "assign"
          ? field(c.value, s.departments)
          : action === "priority"
            ? field(c.value, ["urgent", "high"])
            : text(c.value, 250);
      upsert<Rule>(
        s.rules,
        {
          id,
          name: text(c.name),
          trigger: field(c.trigger, ["new", "negative", "idle", "urgent"]),
          action,
          value,
          enabled: !!c.enabled,
        },
        c.id,
      );
      break;
    }
    case "agent": {
      const department = field(c.department, [...s.departments, "Tümü"]);
      if (
        c.enabled &&
        s.agents.some(
          (a) => a.id !== id && a.enabled && a.department === department,
        )
      )
        throw Error("Bu departmanda zaten etkin bir asistan var.");
      upsert<Agent>(
        s.agents,
        {
          id,
          name: text(c.name),
          department,
          enabled: !!c.enabled,
          tone: field(c.tone, ["friendly", "formal", "concise"]),
          instructions: String(c.instructions || "").slice(0, 4000),
        },
        c.id,
      );
      break;
    }
    case "member": {
      const email = address(c.email);
      if (s.members.some((m) => m.email === email && m.id !== id))
        throw Error("Bu e-posta kullanılıyor.");
      if (id === s.me.id && (c.role !== s.me.role || email !== s.me.email))
        throw Error("Kendi rolünüzü veya e-postanızı değiştiremezsiniz.");
      const member: Member = {
        id,
        name: text(c.name),
        email,
        role: field(c.role, ["agent", "admin"]),
        department: field(c.department, s.departments),
      };
      upsert(s.members, member, c.id);
      if (s.me.id === id) s.me = member;
      break;
    }
    case "removeMember":
      if (id === s.me.id) throw Error("Kendi hesabınızı silemezsiniz.");
      find(s.members, id);
      s.members = s.members.filter((m) => m.id !== id);
      for (const t of s.tickets) if (t.assignee === id) t.assignee = "";
      break;
    case "removeAgent":
      find(s.agents, id);
      s.agents = s.agents.filter((a) => a.id !== id);
      break;
    case "removeRule":
      find(s.rules, id);
      s.rules = s.rules.filter((r) => r.id !== id);
      break;
    default:
      throw Error("Bu işlem çevrimdışı demoda desteklenmiyor.");
  }
}

export const storageKey = key;
export function refreshSnapshot(): State {
  memory = undefined;
  const snap = read();
  memory = copy(snap);
  return snap.spaces.find((s) => s.workspace.id === snap.selected)!;
}
const sandbox: Sandbox = {
  subscribe(onChange) {
    const listener = (e: StorageEvent) => {
      if (e.key === key) onChange(refreshSnapshot());
    };
    window.addEventListener("storage", listener);
    return () => window.removeEventListener("storage", listener);
  },
  load: () => save(read()),
  reset: () => save(fresh()),
  send(c) {
    const snap = read();
    if (c.type === "switch")
      snap.selected = field(
        c.id,
        snap.spaces.map((s) => s.workspace.id),
      );
    else
      edit(
        snap.spaces.find((s) => s.workspace.id === snap.selected)!,
        c,
      );
    return save(snap);
  },
};
export default sandbox;
