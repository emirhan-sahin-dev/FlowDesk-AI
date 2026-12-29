import { useEffect, useRef, useState } from "react";
import {
  Inbox,
  BarChart3,
  BookOpen,
  Workflow,
  Bot,
  Settings2,
  ChevronDown,
  ChevronsUpDown,
  LogOut,
  Check,
  Menu,
  X,
  Users,
  SquarePen,
  Building2,
  CircleHelp,
  FlaskConical,
  Sparkles,
  Search,
  LoaderCircle,
  ChartNoAxesCombined,
  ListChecks,
  UserRound,
} from "lucide-react";
import type { State, Command, Tool, Actions, Ticket } from "../types";
import { request, Sandbox } from "./client";
import {
  Logo,
  Avatar,
  Modal,
  DemoGuide,
  channels,
  last,
  labels,
  relative,
  Empty,
} from "./Common";
import InboxView from "./Inbox";
import Tools from "./Tools";

type Page = Tool | "inbox" | "reports" | "customers" | "tasks";
const pages: { key: Page; title: string; icon: typeof Inbox }[] = [
  { key: "inbox", title: "Gelen kutusu", icon: Inbox },
  { key: "customers", title: "Müşteriler", icon: Users },
  { key: "tasks", title: "Görevler", icon: ListChecks },
  { key: "reports", title: "Raporlar", icon: BarChart3 },
  { key: "agents", title: "AI asistanları", icon: Bot },
  { key: "knowledge", title: "Bilgi bankası", icon: BookOpen },
  { key: "rules", title: "Otomasyonlar", icon: Workflow },
  { key: "settings", title: "Ayarlar", icon: Settings2 },
];
export default function Desk({ sandbox }: { sandbox?: Sandbox }) {
  const [state, set] = useState<State | null>(null),
    [loading, setLoading] = useState(true),
    [toast, show] = useState(""),
    [authError, auth] = useState("");
  const [page, setPage] = useState<Page>("inbox"),
    [selected, select] = useState(""),
    [detail, view] = useState(false);
  const [nav, openNav] = useState(false),
    [drop, menu] = useState(""),
    [modal, pop] = useState(""),
    [busy, wait] = useState(false),
    [online, connect] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    rev = useRef(0);
  function notify(s: string) {
    if (timer.current) clearTimeout(timer.current);
    show(s);
    timer.current = setTimeout(() => show(""), 3500);
  }
  function apply(s: State) {
    rev.current++;
    set(s);
    select((id) => id || s.tickets[0]?.id || "");
  }
  function fail(e: unknown) {
    if (e instanceof Error && "status" in e && e.status === 401) {
      rev.current++;
      set(null);
      pop("");
      auth("Oturum sona erdi. Yeniden giriş yapın.");
    } else notify(e instanceof Error ? e.message : "Bağlantı kurulamadı.");
  }
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        let s: State;
        if (sandbox) s = sandbox.load();
        else {
          try {
            s = await request("state");
          } catch (e) {
            if ((e as { status: number }).status !== 401) throw e;
            if (sessionStorage.getItem("loggedOut")) return;
            try {
              s = await request("demo", {});
            } catch (err) {
              if ([403, 404].includes((err as { status: number }).status))
                return;
              throw err;
            }
          }
        }
        if (live) apply(s);
      } catch {
        if (live) auth("Sunucuya ulaşılamıyor. Bağlantıyı kontrol edin.");
      } finally {
        if (live) setLoading(false);
      }
    }
    load();
    return () => {
      live = false;
    };
  }, [sandbox]);
  useEffect(() => {
    if (sandbox) return sandbox.subscribe(apply);
    if (!state) return;
    let active = true,
      ws: WebSocket,
      timeout: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const id = rev.current;
      request("state")
        .then((s) => {
          if (active && rev.current === id) apply(s);
        })
        .catch((e) => {
          if (active && e.status === 401) fail(e);
        });
    };
    function start() {
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/live",
      );
      ws.onopen = () => {
        if (active) {
          connect(true);
          refresh();
        }
      };
      ws.onmessage = ({ data }) => {
        if (data !== "ping") refresh();
      };
      ws.onclose = () => {
        if (active) {
          connect(false);
          timeout = setTimeout(start, 4000);
        }
      };
    }
    start();
    const id = setInterval(refresh, 45000);
    return () => {
      active = false;
      clearInterval(id);
      clearTimeout(timeout);
      ws.close();
    };
  }, [state?.workspace.id, state?.me.id, sandbox]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        menu("");
        openNav(false);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  const goto = (p: Page) => {
    setPage(p);
    openNav(false);
    menu("");
    view(false);
  };
  function showTicket(t: Ticket) {
    goto("inbox");
    view(true);
    select(t.id);
    if (t.unread) void act({ type: "update", id: t.id, unread: false });
  }
  async function act(c: Command) {
    try {
      const s = sandbox ? sandbox.send(c) : await request("action", c);
      apply(s);
      if (c.type === "switch") {
        select("");
        goto("inbox");
      }
      if (c.type === "new") {
        goto("inbox");
        select(s.tickets[0]?.id);
        view(true);
      }
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }
  async function upload(file: File) {
    try {
      if (sandbox) {
        if (!/\.(txt|md)$/i.test(file.name))
          throw Error(
            "Bu demoda metin belgesi yükleyin. PDF için sunuculu sürümü açın.",
          );
        if (file.size > 5242880)
          throw Error("Dosya boyutu 5 MB sınırını aşıyor.");
        return await act({
          type: "article",
          title: file.name,
          body: await file.text(),
        });
      }
      const f = new FormData();
      f.append("file", file);
      apply(await request("upload", f));
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }
  async function login(data: Record<string, FormDataEntryValue> | null) {
    wait(true);
    auth("");
    try {
      const s = await request(data ? "login" : "demo", data || {});
      sessionStorage.removeItem("loggedOut");
      apply(s);
      goto("inbox");
    } catch (e) {
      auth(e instanceof Error ? e.message : "Giriş yapılamadı.");
    } finally {
      wait(false);
    }
  }
  async function logout() {
    try {
      await request("logout", {});
      sessionStorage.setItem("loggedOut", "1");
      rev.current++;
      set(null);
      menu("");
      select("");
      auth("");
    } catch (e) {
      fail(e);
    }
  }
  if (!state)
    return (
      <div className="sign">
        <div className="panel">
          <Logo />
          {loading ? (
            <p>Çalışma alanı açılıyor…</p>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                login(Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              <h2>Hesabınıza giriş yapın</h2>
              <label>
                E-posta
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="field"
                />
              </label>
              <label>
                Parola
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="field"
                />
              </label>
              {authError && <p role="alert">{authError}</p>}
              <button className="btn primary" disabled={busy}>
                Giriş yap
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => login(null)}
                disabled={busy}
              >
                Demo hesabını aç
              </button>
            </form>
          )}
        </div>
      </div>
    );
  const props: Actions = { state, act, upload, notify };
  const start = () => {
    pop("new");
    openNav(false);
    menu("");
  };
  const unread = state.tickets.filter((t) => t.unread).length;
  return (
    <div className="desk">
      {nav && (
        <button
          aria-label="Menüyü kapat"
          className="nav-shade"
          onClick={() => openNav(false)}
        />
      )}
      <aside
        className={"rail" + (nav ? " visible-nav" : "")}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) menu("");
        }}
      >
        <div className="brand">
          <Logo />
          <button
            className="nav-x"
            aria-label="Kapat"
            onClick={() => openNav(false)}
          >
            <X size={18} />
          </button>
        </div>
        <div className="rail-pop">
          <button
            className="work"
            title={state.workspace.name}
            onClick={() => menu(drop === "tenant" ? "" : "tenant")}
          >
            <i>{state.workspace.name[0]}</i>
            <span className="truncate">{state.workspace.name}</span>
            <ChevronsUpDown size={15} />
          </button>
          {drop === "tenant" && (
            <div className="dropdown">
              {state.workspaces.map((w) => (
                <button
                  key={w.id}
                  onClick={() => act({ type: "switch", id: w.id })}
                >
                  <Building2 size={16} />
                  {w.name}
                  {w.id === state.workspace.id && <Check size={15} />}
                </button>
              ))}
            </div>
          )}
        </div>
        <nav>
          {pages.slice(0, -1).map(({ key, title, icon: Icon }, i) => (
            <div key={key}>
              {[0, 4].includes(i) && (
                <div className="nav-label">
                  {i ? "YAPAY ZEKÂ" : "ÇALIŞMA ALANI"}
                </div>
              )}
              <button
                className={"nav-btn " + (key === page ? "active" : "")}
                title={title}
                aria-label={title}
                onClick={() => goto(key)}
              >
                <Icon size={19} />
                <span>{title}</span>
                {key === "inbox" && unread > 0 && <b>{unread}</b>}
              </button>
            </div>
          ))}
        </nav>
        <div className="rail-bottom">
          {sandbox && (
            <a
              href="#try"
              target="_blank"
              rel="noreferrer"
              title="AI ile dene"
              className="nav-btn"
              style={{ color: "#e7deff" }}
            >
              <Sparkles size={18} />
              <span>AI ile dene</span>
            </a>
          )}
          {state.customerChat !== false && (
            <a
              href={sandbox ? "#customer" : "/customer"}
              target="_blank"
              rel="noreferrer"
              title="Müşteri ekranı"
              className="nav-btn customer-link"
            >
              <FlaskConical size={18} />
              <span>Müşteri ekranı</span>
            </a>
          )}
          <button
            className="nav-btn"
            title="Nasıl kullanılır?"
            onClick={() => {
              openNav(false);
              pop("how");
            }}
          >
            <CircleHelp size={19} />
            <span>Nasıl kullanılır?</span>
          </button>
          <button
            className={"nav-btn " + (page === "settings" ? "active" : "")}
            title="Ayarlar"
            onClick={() => goto("settings")}
          >
            <Settings2 size={19} />
            <span>Ayarlar</span>
          </button>
          <div className="rail-pop">
            <button
              className="account"
              aria-label="Hesabım"
              onClick={() => menu(drop === "me" ? "" : "me")}
            >
              <Avatar name={state.me.name} size={34} />
              <span className="truncate">
                {state.me.name}
                <small>
                  {state.me.role === "admin" ? "Yönetici" : "Temsilci"}
                </small>
              </span>
              <ChevronDown size={14} />
            </button>
            {drop === "me" && (
              <div className="dropdown above">
                <button onClick={() => goto("settings")}>
                  <UserRound size={16} />
                  Ekip ayarları
                </button>
                {sandbox ? (
                  <button
                    onClick={() => {
                      menu("");
                      pop("reset");
                    }}
                  >
                    <FlaskConical size={16} />
                    Demoyu sıfırla
                  </button>
                ) : (
                  <button onClick={logout}>
                    <LogOut size={16} />
                    Çıkış yap
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
      <div className="stage">
        <header className="mobile-top">
          <button
            className="icon-btn"
            aria-label="Menü"
            onClick={() => openNav(true)}
          >
            <Menu size={21} />
          </button>
          <Logo />
          <button className="icon-btn" aria-label="Yeni talep" onClick={start}>
            <SquarePen size={19} />
          </button>
        </header>
        {page === "inbox" ? (
          <InboxView
            {...props}
            live={online}
            start={start}
            guide={() => pop("how")}
            selected={selected}
            choose={showTicket}
            detail={detail}
            view={view}
          />
        ) : (
          <>
            <header className="section-head">
              <h1>{pages.find((p) => p.key === page)?.title}</h1>
              <button className="btn" onClick={start}>
                <SquarePen size={16} />
                Yeni talep
              </button>
            </header>
            <div key={page} className="section-scroll">
              {page === "customers" ||
              page === "reports" ||
              page === "tasks" ? (
                <Summary {...props} page={page} choose={showTicket} />
              ) : (
                <Tools page={page} {...props} />
              )}
            </div>
          </>
        )}
      </div>
      {modal === "new" && (
        <Modal title="Yeni müşteri talebi" close={() => pop("")}>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              const data = Object.fromEntries(new FormData(e.currentTarget));
              if (await act({ type: "new", ...data })) pop("");
              wait(false);
            }}
          >
            <div className="form-pair">
              <label>
                Ad soyad
                <input
                  name="name"
                  className="field"
                  required
                  maxLength={75}
                  defaultValue={state.mode === "openai" ? "" : "Deniz Kılıç"}
                />
              </label>
              <label>
                Kanal
                <select name="channel" className="field">
                  {channels.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              E-posta
              <input
                className="field"
                type="email"
                name="email"
                required
                maxLength={120}
                defaultValue={
                  state.mode === "openai" ? "" : "deniz@example.test"
                }
              />
            </label>
            <label>
              Konu
              <input
                className="field"
                name="subject"
                required
                maxLength={120}
                placeholder="Örn. Kargo takibi"
              />
            </label>
            <label>
              Müşterinin mesajı
              <textarea
                className="field"
                name="body"
                required
                maxLength={3000}
                placeholder="Siparişimi kaç gün içinde iade edebilirim?"
              />
            </label>
            <button className="btn primary" disabled={busy}>
              {busy ? (
                <>
                  <LoaderCircle className="animate-spin" size={16} />
                  İşleniyor…
                </>
              ) : (
                "Talep oluştur"
              )}
            </button>
          </form>
        </Modal>
      )}
      {modal === "how" && (
        <Modal title="FlowDesk AI’ı deneyin" close={() => pop("")}>
          <DemoGuide
            state={state}
            onStart={start}
            reset={sandbox ? () => pop("reset") : undefined}
          />
        </Modal>
      )}
      {modal === "reset" && sandbox && (
        <Modal title="Demoyu sıfırla" close={() => pop("")}>
          <p>
            Bu tarayıcıdaki demo değişiklikleri silinip başlangıç verileri geri
            yüklenecek.
          </p>
          <div className="flex gap-2 mt-5 justify-end">
            <button className="btn" onClick={() => pop("")}>
              Vazgeç
            </button>
            <button
              className="btn danger"
              onClick={() => {
                apply(sandbox.reset());
                goto("inbox");
                select("");
                pop("");
              }}
            >
              Sıfırla
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="fd-toast" role="status">
          {toast}
          <button aria-label="Kapat" onClick={() => show("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
function Summary({
  page,
  state,
  act,
  choose,
}: Actions & { page: string; choose: (t: Ticket) => void }) {
  const [q, search] = useState("");
  const tickets = state.tickets;
  const tasks = tickets
    .flatMap((t) => t.tasks.map((task) => ({ task, t })))
    .sort((a, b) => Number(a.task.done) - Number(b.task.done));
  const customers = Array.from(new Map(tickets.map((t) => [t.email, t])).keys())
    .map((email) => tickets.filter((t) => t.email === email))
    .filter((group) =>
      (group[0].name + group[0].email)
        .toLocaleLowerCase("tr")
        .includes(q.toLocaleLowerCase("tr")),
    );
  if (page === "reports")
    return (
      <section className="sheet-fd">
        <h2>Destek performansı</h2>
        <p>Çalışma alanındaki tüm kayıtlar</p>
        <div className="metrics-fd">
          {[
            ["Toplam talep", tickets.length],
            ["Çözülen", tickets.filter((t) => t.status === "resolved").length],
            ["Asistan çağrısı", state.usage.calls],
            ["Tahmini API maliyeti", "$" + state.usage.cost.toFixed(4)],
          ].map(([k, v]) => (
            <div key={k} className="panel">
              {k}
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <div className="graphs-fd">
          {[channels, state.departments].map((list, i) => (
            <div key={i} className="panel">
              <h3>
                <ChartNoAxesCombined size={17} />
                {i ? "Departman dağılımı" : "Kanal dağılımı"}
              </h3>
              {list.map((ch) => {
                const n = tickets.filter(
                  (t) => t[i ? "department" : "channel"] === ch,
                ).length;
                return (
                  <div key={ch}>
                    <span>{ch}</span>
                    <b>{n}</b>
                    <div>
                      <i
                        style={{
                          width: (n / Math.max(1, tickets.length)) * 100 + "%",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <p>
          Toplam {state.usage.tokens.toLocaleString("tr")} token kullanıldı.
          Yerel yanıtlar için API maliyeti oluşmaz.
        </p>
      </section>
    );
  return (
    <section className="sheet-fd">
      <h2>{page === "tasks" ? "Ekip görevleri" : "Müşteri rehberi"}</h2>
      <p>
        {page === "tasks"
          ? "Konuşmalara bağlı açık ve tamamlanmış işler."
          : "Müşteriyi seçerek son konuşmaya dönün."}
      </p>
      {page === "customers" ? (
        <>
          <label className="lookup">
            <Search size={17} />
            <input
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="Ad veya e-posta ara"
            />
          </label>
          <div className="panel">
            {customers.map(([t, ...others]) => (
              <button
                className="summary-row"
                key={t.email}
                onClick={() => choose(t)}
              >
                <Avatar name={t.name} />
                <span className="truncate">
                  <b>{t.name}</b>
                  <small>{t.email}</small>
                </span>
                <span>{others.length + 1} talep</span>
                <span>{relative(last(t).at)}</span>
              </button>
            ))}
            {!customers.length && <Empty>Müşteri bulunamadı.</Empty>}
          </div>
        </>
      ) : (
        <div className="panel">
          {tasks.map(({ t, task }) => (
            <div className="summary-row" key={t.id + task.id}>
              <input
                type="checkbox"
                aria-label={task.title}
                checked={task.done}
                onChange={() =>
                  act({ type: "toggle", id: t.id, taskId: task.id })
                }
              />
              <button
                style={{
                  textDecoration: task.done ? "line-through" : undefined,
                }}
                onClick={() => choose(t)}
              >
                {task.title}
                <small>
                  {t.name} · #{t.id} · {labels[t.status]}
                </small>
              </button>
            </div>
          ))}
          {!tasks.length && (
            <Empty>
              Henüz görev yok. Bir talebin detaylarından görev ekleyebilirsiniz.
            </Empty>
          )}
        </div>
      )}
    </section>
  );
}
