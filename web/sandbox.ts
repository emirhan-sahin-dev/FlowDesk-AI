// Browser-only adapter for the portable demo. No network or account credentials.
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
  return { selected: main.workspace.id, spaces: [main, second], reminders: {} };
}

function read(): Snapshot {
  if (memory) return copy(memory);
  try {
    const stored: Snapshot = JSON.parse(localStorage.getItem(key) || "null");
    if (
      stored?.spaces?.some(
        (s) => s.workspace.id === stored.selected && s.mode === "offline",
      )
    )
      return stored;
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
const ignored = new Set(
  "ama bana ben beni bir ile bu acik cok nasil neden ne zaman suresi kadar lutfen iyi gunler merhaba alabilir misiniz istiyorum hala icin hakkinda siparis urun hangi sonra kacinci once hafta".split(
    " ",
  ),
);
const terms = (str: string) =>
  new Set(
    fold(str)
      .split(" ")
      .filter((w) => w.length >= 3 && !ignored.has(w) && !/^\d+$/.test(w))
      .map((w) => w.slice(0, 5))
      .filter((w) => w !== "sipar" && w !== "urunl"),
  );
const topics: [string, RegExp, RegExp?][] = [
  ["Sipariş iptali", /\b(iptal|vazgec)/, /\biptal/],
  ["Teslimat adresi", /\badres/],
  [
    "Ücret iadesi",
    /\b(para iade|ucret iade|param|geri ode)/,
    /\b(aktar|iade tutar|geri ode)/,
  ],
  ["Ürün değişimi", /\b(degis|beden)/, /\b(degisim|beden)/],
  ["İade", /\biade/],
  ["Fatura", /\bfatura/],
  ["Garanti", /\b(garanti|kirik|ariza|hasar|bozuk)/, /\bgaranti/],
  ["Hediye kartı", /\b(hediye kart|hediye cek)/],
  ["Ödeme", /\btaksit/],
  ["Ödeme", /\b(odeme|kart|tahsil)/],
  [
    "Kargo ücreti",
    /\b(kargo ucret|ucretsiz kargo|kargo bedel)/,
    /\b(ucretsiz|kargo ucret)/,
  ],
  ["Kargo takibi", /\b(kargo|teslim|gonderi|takip)/],
  ["Sipariş durumu", /\bsiparis/, /\b(takip|yola)/],
  ["Stok bilgisi", /\b(stok|stog|tuken)/],
  ["Ürün bilgisi", /\b(fiyat|renk|model)/],
  ["Hesap erişimi", /\b(sifre|giris|hesab|hesap)/],
];

function draft(s: State, t: Ticket) {
  const agent = [t.department, "Tümü"]
    .map((d) => s.agents.find((a) => a.department === d && a.enabled))
    .find(Boolean);
  const body = t.messages.findLast((m) => m.from === "customer")?.body;
  if (!agent || !body) {
    delete t.ai;
    return;
  }
  const query = fold(body);
  const thanks =
    /\b(tesekkur|sagol|sag ol)/.test(query) &&
    !/\b(ama|ancak|iade|iptal)/.test(query);
  const topic = topics.find(([, match]) => match.test(query));
  const intent = thanks ? "Teşekkür" : topic?.[0] || "Genel destek";
  const focus = topic?.[2] || topic?.[1];
  const negative =
    /\b(acil|hala|hata|gelmedi|yanlis|sikayet|gecik|kirik|bozuk|bekliyorum|sorun|berbat|memnun degil|kotu|hasar|magdur|ulasmadi)/.test(
      query,
    );
  const positive = thanks || /\b(harika|memnun|mukemmel|bayildi)/.test(query);
  const words = terms(query);
  function score(content: string) {
    const matching = [...terms(content)].filter((w) => words.has(w)).length;
    return matching * 2 + (focus?.test(fold(content)) ? 5 : 0);
  }
  let best = 0,
    excerpt = "",
    source = "";
  if (!thanks)
    for (const article of s.articles) {
      if (
        focus &&
        [
          "Stok bilgisi",
          "Ürün bilgisi",
          "Ürün değişimi",
          "Kargo ücreti",
          "Hediye kartı",
        ].includes(intent) &&
        !focus.test(fold(article.title + " " + article.body))
      )
        continue;
      const titleScore = score(article.title);
      for (const sentence of article.body.split(/(?<=[.!?])\s+|\n+/)) {
        const value = titleScore + score(sentence);
        if (value > best && sentence.trim()) {
          best = value;
          source = article.id;
          excerpt = sentence.trim();
        }
      }
    }
  const sensitive = [
    "Sipariş iptali",
    "Teslimat adresi",
    "İade",
    "Ödeme",
    "Ücret iadesi",
    "Ürün değişimi",
  ].includes(intent);
  const order =
    t.order &&
    (sensitive ||
      ["Kargo takibi", "Sipariş durumu", "Fatura"].includes(intent)) &&
    (query.match(/\d{4,}/g) || []).every((n) => t.order?.id.includes(n))
      ? t.order
      : undefined;
  const askNumber =
    !order &&
    (intent === "Sipariş durumu" ||
      (intent === "Kargo takibi" &&
        /\b(nerede\b|gelmedi|gecik|ulasma|hala)/.test(query)));
  const handoff = sensitive || askNumber || !(source || order || thanks);
  const greeting =
    agent.tone === "formal"
      ? "Merhaba, iletiniz için teşekkür ederiz.\n"
      : agent.tone === "friendly"
        ? "Merhaba " + t.name.split(" ")[0] + ",\n"
        : "";
  const reply = [];
  if (negative && !thanks && agent.tone !== "concise")
    reply.push("Yaşadığınız aksaklık için üzgünüz.");
  if (order)
    reply.push(
      order.id + " numaralı siparişinizin durumu “" + order.status + "”.",
    );
  if (source)
    reply.push(excerpt.length > 360 ? excerpt.slice(0, 357) + "…" : excerpt);
  if (thanks) reply.push("Rica ederiz. Yardımcı olabildiysek ne mutlu!");
  if (askNumber)
    reply.push(
      "Kontrol edebilmemiz için sipariş numaranızı paylaşabilir misiniz?",
    );
  else if (handoff)
    reply.push("Ekibimiz talebinizi inceleyip size dönüş yapacak.");
  s.usage.calls++;
  t.ai = {
    intent,
    draft: greeting + reply.join(" "),
    sources: source ? [source] : [],
    sentiment: negative && !thanks ? "Olumsuz" : positive ? "Olumlu" : "Nötr",
    handoff,
    model: "local",
  };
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
  } else if (from === "agent") {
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
    append(s, t, "customer", text(c.body, 6000), true);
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
