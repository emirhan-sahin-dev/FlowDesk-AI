import { AssistantDetails } from "./AssistantDetails";
import { useEffect, useRef, useState, Fragment } from "react";
import {
  SlidersHorizontal,
  Search,
  Plus,
  Check,
  Undo2,
  PanelRight,
  ChevronLeft,
  ChevronDown,
  Tag,
  Frown,
  Smile,
  Meh,
  RefreshCw,
  FileText,
  Send,
  LockKeyhole,
  Sparkles,
  CheckCheck,
  Package,
  MessageSquarePlus,
  Copy,
  NotebookPen,
  CheckCircle2,
  UserRound,
  LoaderCircle,
  X,
  SquarePen,
  TriangleAlert,
  ListChecks,
} from "lucide-react";
import type { Ticket, Actions, Status, Article } from "../types";
import {
  Avatar,
  Channel,
  Modal,
  labels,
  last,
  levels,
  channels,
  relative,
  dateText,
  clock,
  Empty,
} from "./Common";
type Props = Actions & {
  live: boolean;
  start: () => void;
  guide: () => void;
  selected: string;
  choose: (t: Ticket) => void;
  detail: boolean;
  view: (d: boolean) => void;
};
const tabNames = {
  all: "Tümü",
  open: "Açık",
  pending: "Bekleyen",
  resolved: "Çözülen",
};
export default function InboxView(p: Props) {
  const { state, selected, choose, start, detail, view, guide } = p;
  const [q, query] = useState(""),
    [tab, filter] = useState<Status | "all">("all"),
    [channel, setChannel] = useState(""),
    [more, showMore] = useState(false),
    [mine, me] = useState(false);
  const [side, show] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Hold unsent text in memory for each tab of each ticket. Never sync notes or
  // drafts into another operator's session, even when the conversation changes.
  const drafts = useRef(new Map<string, string>());

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        show(false);
        showMore(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        view(false);
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [view]);
  const match = state.tickets.filter(
    (t) =>
      (!mine || t.assignee === state.me.id) &&
      (!channel || channel === t.channel) &&
      [t.name, t.email, t.subject, t.id, ...t.messages.map((m) => m.body)]
        .join(" ")
        .toLocaleLowerCase("tr")
        .includes(q.toLocaleLowerCase("tr")),
  );
  const list = match.filter((t) => tab === "all" || t.status === tab);
  const cur = list.find((t) => t.id === selected) || list[0];
  useEffect(() => {
    if (detail && selected && !list.some((t) => t.id === selected)) {
      filter("all");
      me(false);
      setChannel("");
      query("");
    }
  }, [detail, selected]); // Reveal new tickets even when previous list was filtered.
  return (
    <div
      className={
        "inbox-grid " + (detail ? "is-detail " : "") + (side ? "show-side" : "")
      }
    >
      <section className="inbox-list">
        <div className="list-head">
          <div className="flex items-center justify-between">
            <h1>Gelen kutusu</h1>
            <button
              className="btn primary create-fd"
              onClick={start}
              aria-label="Yeni talep"
              title="Yeni talep"
            >
              <Plus size={20} />
            </button>
          </div>
          <div className="searchline">
            <label className="lookup">
              <Search size={16} />
              <input
                placeholder="Taleplerde ara"
                ref={input}
                value={q}
                onChange={(e) => query(e.target.value)}
              />
              {!q && <kbd>Ctrl K</kbd>}
            </label>
            <button
              className={"btn filter-btn " + (channel || mine ? "chosen" : "")}
              aria-label="Filtreler"
              title="Filtreler"
              onClick={() => showMore(!more)}
            >
              <SlidersHorizontal size={17} />
            </button>
            {more && (
              <div className="filter-menu panel">
                <label className="label">
                  Kanal
                  <select
                    className="field mt-1"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                  >
                    <option value="">Tüm kanallar</option>
                    {channels.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 my-3">
                  <input
                    type="checkbox"
                    checked={mine}
                    onChange={(e) => me(e.target.checked)}
                  />
                  Bana atananlar
                </label>
                <div className="flex justify-between">
                  <button
                    className="btn subtle"
                    onClick={() => {
                      setChannel("");
                      me(false);
                    }}
                  >
                    Sıfırla
                  </button>
                  <button
                    className="btn primary"
                    onClick={() => showMore(false)}
                  >
                    Tamam
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="tabs-fd">
          {(Object.keys(tabNames) as (keyof typeof tabNames)[]).map((k) => (
            <button
              key={k}
              onClick={() => filter(k)}
              className={k === tab ? "on" : ""}
            >
              {tabNames[k]}
              {k === "all" && <b>{match.length}</b>}
            </button>
          ))}
        </div>
        <div className="ticket-scroll">
          {list.map((t) => (
            <button
              className={
                "ticket " +
                (cur === t ? "selected " : "") +
                (t.unread ? "unread" : "")
              }
              key={t.id}
              onClick={() => choose(t)}
            >
              <Avatar name={t.name} channel={t.channel} size={39} />
              <div className="ticket-copy">
                <div>
                  <b className="truncate">{t.name}</b>
                  <time>{relative(last(t).at)}</time>
                </div>
                <div>
                  <span className="truncate">{t.subject}</span>
                  {t.unread && <i />}
                </div>
                <div className="truncate excerpt">
                  {last(t).automated ? "Asistan · " : last(t).from === "agent" ? "Siz: " : ""}
                  {last(t).body}
                </div>
              </div>
            </button>
          ))}
          {!list.length && <Empty>Bu filtrede talep bulunamadı.</Empty>}
        </div>
        <button className="demo-foot" onClick={guide}>
          <span
            className={
              p.live
                ? "pulse-live"
                : state.mode === "offline"
                  ? "pulse-offline"
                  : "pulse-wait"
            }
          />
          {state.mode === "offline"
            ? "Tarayıcı demosu"
            : p.live
              ? "Canlı bağlantı"
              : "Yeniden bağlanıyor"}
          <span>{state.mode === "openai" ? "Yardım" : "Demoyu keşfet"}</span>
        </button>
      </section>
      {cur ? (
        <Conversation
          key={state.workspace.id + cur.id}
          drafts={drafts}
          t={cur}
          show={show}
          side={side}
          {...p}
        />
      ) : (
        <div className="no-ticket">
          <Empty>
            Görüntülenecek talep yok.
            <button className="btn primary" onClick={start}>
              Yeni talep
            </button>
            <button className="btn" onClick={() => view(false)}>
              Listeye dön
            </button>
          </Empty>
        </div>
      )}
    </div>
  );
}

function Conversation({
  t,
  drafts,
  state,
  act,
  notify,
  show,
  view,
  side,
}: Props & {
  t: Ticket;
  drafts: React.RefObject<Map<string, string>>;
  show: (x: boolean) => void;
  side: boolean;
}) {
  const scope = [state.workspace.id, state.me.id, t.id, t.messages[0].id].join(
    "/",
  );
  const [reply, setReply] = useState(() => drafts.current.get(scope) || ""),
    [note, setNote] = useState(() => drafts.current.get(scope + "/note") || ""),
    [internal, toggle] = useState(false),
    [busy, wait] = useState(false),
    [pending, spin] = useState(false);
  const [source, inspect] = useState<Article | null>(null),
    [sim, simulate] = useState(false),
    [expand, open] = useState(false);
  const [adding, task] = useState(false),
    [replace, confirm] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null),
    stream = useRef<HTMLDivElement>(null);
  const inspectPane = useRef<HTMLDivElement>(null);
  async function focusAI() {
    if (!ai) await analyze();
    if (window.matchMedia("(max-width: 1150px)").matches) {
      show(true);
      return;
    }
    const node = inspectPane.current;
    if (!node) return;
    node.scrollTop = 0;
    node.parentElement?.classList.remove("assist-focus");
    requestAnimationFrame(() =>
      node.parentElement?.classList.add("assist-focus"),
    );
    node
      .querySelector<HTMLButtonElement>(".apply-draft")
      ?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const node = stream.current!;
    const scroll = () => {
      node.scrollTop = node.scrollHeight;
    };
    scroll();
    const observer = new ResizeObserver(scroll);
    observer.observe(node);
    return () => observer.disconnect();
  }, [t.messages.length]);
  function cache(key: string, setter: (v: string) => void, value: string) {
    if (value) drafts.current.set(key, value);
    else drafts.current.delete(key);
    setter(value);
  }
  const write = (v: string) => cache(scope, setReply, v);
  const scribble = (v: string) => cache(scope + "/note", setNote, v);
  const ai = t.ai,
    done = t.status === "resolved",
    body = internal ? note : reply,
    change = internal ? scribble : write;
  const dispatch = (type: string, extra: Record<string, unknown> = {}) =>
    act({ type, id: t.id, ...extra });
  const update = (field: string, value: string) =>
    dispatch("update", { [field]: value });
  async function send() {
    if (!body.trim() || busy) return;
    wait(true);
    if (
      await dispatch("message", {
        from: internal ? "note" : "agent",
        body: body.trim(),
      })
    ) {
      change("");
      if (internal) toggle(false);
      notify(internal ? "İç not eklendi." : "Yanıt konuşmaya kaydedildi.");
    }
    wait(false);
  }
  async function analyze() {
    spin(true);
    await dispatch("analyze");
    spin(false);
  }
  function useDraft() {
    confirm(false);
    toggle(false);
    write(ai?.draft || "");
    show(false);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(0, 0);
    });
  }
  const sentiment =
    ai?.sentiment === "Olumsuz"
      ? Frown
      : ai?.sentiment === "Olumlu"
        ? Smile
        : Meh;
  const Feeling = sentiment;
  return (
    <>
      <section className="conversation">
        <header className="thread-head">
          <button
            className="icon-btn back-fd"
            aria-label="Gelen kutusuna dön"
            onClick={() => view(false)}
          >
            <ChevronLeft size={21} />
          </button>
          <Avatar name={t.name} size={40} />
          <div className="thread-title">
            <h2 className="truncate">{t.name}</h2>
            <div>
              <Channel name={t.channel} size={14} />
              {t.channel}
              <i />#{t.id}
            </div>
          </div>
          <button
            className={"btn resolve " + (done ? "undo" : "")}
            onClick={async () => {
              if (await update("status", done ? "open" : "resolved"))
                notify(done ? "Talep yeniden açıldı." : "Talep çözüldü.");
            }}
          >
            {done ? <Undo2 size={16} /> : <Check size={16} />}
            {done ? "Yeniden aç" : "Çöz"}
          </button>
          <button
            className="icon-btn side-switch"
            title="Asistan ve detaylar"
            aria-label="Asistan ve detaylar"
            onClick={() => show(!side)}
          >
            <PanelRight size={19} />
          </button>
        </header>
        <section className="subject-row">
          <div className="truncate">{t.subject}</div>
          <span className={"status-" + t.status}>
            <i />
            {labels[t.status]}
          </span>
        </section>
        <div className="stream" ref={stream} aria-label="Mesajlar">
          {t.messages.map((m, i) => {
            const incoming = m.from === "customer",
              above = t.messages[i - 1],
              stacked =
                above &&
                above.from === m.from &&
                above.author === m.author &&
                dateText(above.at) === dateText(m.at);
            return (
              <Fragment key={m.id}>
                {(!above || dateText(above.at) !== dateText(m.at)) && (
                  <div className="date-fd">{dateText(m.at)}</div>
                )}
                <div
                  className={"line-fd " + m.from + (stacked ? " stacked" : "")}
                >
                  {m.from !== "note" && (
                    <Avatar
                      name={incoming ? t.name : m.author || state.me.name}
                      size={30}
                    />
                  )}
                  <div className="message-content">
                    {m.from === "note" && (
                      <span>
                        <LockKeyhole size={13} />
                        İç not · {m.author || state.me.name}
                      </span>
                    )}
                    <div className="bubble">{m.body}</div>
                    <div className="sent-at">
                      {m.from === "agent" && (
                        <span>{m.author || state.me.name} · </span>
                      )}
                      {clock(m.at)}
                      {m.from === "agent" && <CheckCheck size={14} />}
                    </div>
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>
        <footer className="compose-wrap">
          <div className={"compose " + (internal ? "internal" : "")}>
            <div className="compose-tabs">
              <button
                onClick={() => toggle(false)}
                className={internal ? "" : "on"}
              >
                Yanıtla
              </button>
              <button
                onClick={() => toggle(true)}
                className={internal ? "on" : ""}
              >
                <LockKeyhole size={13} />
                İç not
              </button>
              <button
                className="simulate"
                onClick={() => simulate(true)}
                title="Müşteriden gelen bir mesaj ekleyin"
              >
                <MessageSquarePlus size={15} />
                Müşteri mesajı
              </button>
            </div>
            <textarea
              aria-label={internal ? "İç not metni" : "Yanıt metni"}
              ref={input}
              disabled={busy}
              value={body}
              maxLength={5000}
              rows={body.length > 140 ? 4 : 2}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={
                internal
                  ? "Yalnızca ekibiniz görebilir…"
                  : "Yanıtınızı buraya yazın…"
              }
            />
            <div className="compose-actions">
              <button className="mini-ai" disabled={pending} onClick={focusAI}>
                <Sparkles size={16} />
                AI asistan
              </button>
              <button
                className="btn primary"
                title="Ctrl + Enter"
                disabled={busy || !body.trim()}
                onClick={send}
              >
                {busy ? (
                  <LoaderCircle className="animate-spin" size={15} />
                ) : internal ? (
                  <NotebookPen size={15} />
                ) : (
                  <Send size={15} />
                )}
                {internal ? "Not ekle" : "Gönder"}
              </button>
            </div>
          </div>
        </footer>
      </section>
      {side && (
        <button
          aria-label="Paneli kapat"
          className="side-shade"
          onClick={() => show(false)}
        />
      )}
      <aside className="assistant-pane">
        <header>
          <span className="ai-gem">
            <Sparkles size={18} />
          </span>
          <h2>AI Asistan</h2>
          <button
            className="icon-btn"
            onClick={analyze}
            disabled={pending}
            aria-label="Tekrar analiz et"
            title="Tekrar analiz et"
          >
            <RefreshCw size={16} className={pending ? "animate-spin" : ""} />
          </button>
          <button
            className="icon-btn close-panel"
            onClick={() => show(false)}
            aria-label="Kapat"
          >
            <X size={18} />
          </button>
        </header>
        <div className="inspector" ref={inspectPane}>
          {ai ? (
            <>
              <section className="analysis">
                <div>
                  <span>
                    <Tag size={15} />
                    Niyet
                  </span>
                  <b>{ai.intent}</b>
                </div>
                <div>
                  <span>
                    <Feeling size={16} />
                    Duygu
                  </span>
                  <b
                    className={
                      "feel " +
                      (ai.sentiment === "Olumsuz"
                        ? "negative"
                        : ai.sentiment === "Olumlu"
                          ? "positive"
                          : "")
                    }
                  >
                    {ai.sentiment}
                  </b>
                </div>
              </section>
              <AssistantDetails
                ai={ai}
                articles={state.articles}
                inspect={inspect}
              />
              <section className="suggestion">
                <div className="suggestion-title">
                  <Sparkles size={16} />
                  <h3>Yanıt önerisi</h3>
                  <button
                    className="icon-btn"
                    title="Kopyala"
                    aria-label="Kopyala"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(ai.draft);
                        notify("Taslak kopyalandı.");
                      } catch {
                        notify("Tarayıcınız kopyalamaya izin vermiyor.");
                      }
                    }}
                  >
                    <Copy size={15} />
                  </button>
                </div>
                <p>{ai.draft}</p>
                {ai.sources
                  .map((id) => state.articles.find((a) => a.id === id))
                  .map(
                    (a) =>
                      a && (
                        <button
                          key={a.id}
                          className="ref-doc"
                          title="Kaynağı aç"
                          onClick={() => inspect(a)}
                        >
                          <FileText size={14} />
                          <span className="truncate">{a.title}</span>
                        </button>
                      ),
                  )}
                {ai.handoff && (
                  <div className="review">
                    <TriangleAlert size={14} />
                    Ekip onayı gerekli
                  </div>
                )}
                <button
                  className="btn primary apply-draft"
                  onClick={() =>
                    reply.trim() && reply !== ai.draft
                      ? confirm(true)
                      : useDraft()
                  }
                >
                  <SquarePen size={15} />
                  Taslağı kullan
                </button>
                <small>
                  {ai.model === "local" ? "Yerel asistan" : "AI asistan"} ·
                  {ai.sent ? "Asistan bu yanıtı gönderdi." : "Göndermeden önce kontrol edin"}
                </small>
              </section>
            </>
          ) : (
            <div className="no-ai">
              <Sparkles size={24} />
              <p>
                {last(t).from === "agent"
                  ? "Yanıt kaydedildi. Yeni bir müşteri mesajı geldiğinde tekrar analiz edilir."
                  : "Bu departman için etkin bir asistanı kontrol edin."}
              </p>
              <button className="btn" disabled={pending} onClick={analyze}>
                Tekrar analiz et
              </button>
            </div>
          )}
          <section className="fields">
            <h3>Talep detayları</h3>
            {(
              [
                ["Durum", "status", Object.entries(labels)],
                ["Öncelik", "priority", Object.entries(levels)],
                [
                  "Atanan",
                  "assignee",
                  [
                    ["", "Atanmadı"],
                    ...state.members.map((m) => [m.id, m.name]),
                  ],
                ],
                [
                  "Departman",
                  "department",
                  state.departments.map((d) => [d, d]),
                ],
              ] as [
                string,
                "status" | "priority" | "assignee" | "department",
                string[][],
              ][]
            ).map(([title, k, options]) => (
              <label key={k}>
                <span>{title}</span>
                <div>
                  {k === "priority" && <i className={"flag " + t.priority} />}
                  <select
                    aria-label={title}
                    value={t[k]}
                    onChange={(e) => update(k, e.target.value)}
                  >
                    {options.map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </label>
            ))}
          </section>
          <section className="details-fd">
            <button onClick={() => open(!expand)} aria-expanded={expand}>
              <UserRound size={16} />
              Müşteri bilgileri
              <ChevronDown size={16} />
            </button>
            {expand && (
              <div className="extra">
                <p>{t.email}</p>
                <p>
                  {state.tickets.filter((o) => o.email === t.email).length}{" "}
                  talep
                </p>
              </div>
            )}
            {t.order && (
              <div className="order">
                <Package size={18} />
                <div>
                  <b>#{t.order.id}</b>
                  <p>
                    {t.order.product} · {t.order.amount}
                  </p>
                </div>
                <small>{t.order.status}</small>
              </div>
            )}
          </section>
          <section className="details-fd">
            <button onClick={() => task(!adding)}>
              <ListChecks size={17} />
              Görevler ({t.tasks.length})<Plus size={17} />
            </button>
            {t.tasks.map((a) => (
              <label key={a.id} className="flex gap-2 my-2">
                <input
                  type="checkbox"
                  checked={a.done}
                  onChange={() => dispatch("toggle", { taskId: a.id })}
                />
                {a.title}
              </label>
            ))}
            {adding && (
              <form
                className="flex gap-1 mt-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await dispatch("task", {
                      title: new FormData(e.currentTarget).get("title"),
                    })
                  )
                    task(false);
                }}
              >
                <input
                  className="field"
                  name="title"
                  autoFocus
                  required
                  maxLength={140}
                  placeholder="Görev adı"
                />
                <button className="icon-btn" title="Görev ekle">
                  <CheckCircle2 size={19} />
                </button>
              </form>
            )}
          </section>
        </div>
      </aside>
      {source && (
        <Modal title={source.title} close={() => inspect(null)}>
          <p className="whitespace-pre-wrap leading-7">{source.body}</p>
        </Modal>
      )}
      {replace && (
        <Modal title="Taslak değiştirilsin mi?" close={() => confirm(false)}>
          <p>Yazdığınız yanıtın yerine asistanın önerisi gelecek.</p>
          <button className="btn primary mt-4" onClick={useDraft}>
            Taslağı değiştir
          </button>
        </Modal>
      )}
      {sim && (
        <Modal title="Müşteri mesajı ekle" close={() => simulate(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              if (
                await dispatch("message", {
                  from: "customer",
                  body: new FormData(e.currentTarget).get("body"),
                })
              )
                simulate(false);
              wait(false);
            }}
          >
            <label>
              {t.name} adına gelen mesajı kaydedin.
              <textarea
                className="field mt-3"
                name="body"
                required
                maxLength={3000}
                placeholder="Kargo ne zaman gelir?"
              />
            </label>
            <button disabled={busy} className="btn primary mt-3">
              {busy ? "İşleniyor…" : "Mesajı ekle"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
