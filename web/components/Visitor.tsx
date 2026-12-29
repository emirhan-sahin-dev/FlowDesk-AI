"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  CircleHelp,
  CreditCard,
  FileText,
  Headset,
  PackageSearch,
  PanelsTopLeft,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Truck,
} from "lucide-react";
import { nameInPreview, conversationalReply } from "../preview-memory";
import { draft } from "../sandbox";
import { citedPassages, Confidence } from "./AssistantDetails";
import type { Article, Command, State, Ticket } from "../types";
import { clock, Logo, Modal } from "./Common";

type VisitorProps = {
  state: State;
  send: (command: Command) => State;
  exit: () => void;
};

const scenarios = [
  {
    label: "İade ve geri ödeme",
    body: "Ürünümü kaç gün içinde iade edebilirim? Param ne zaman kartıma geri yatar?",
    icon: RotateCcw,
  },
  {
    label: "Gecikme ve iptal",
    body: "Siparişim bir haftadır kargoya verilmedi. Artık beklemek istemiyorum, siparişimi iptal edebilir miyim?",
    icon: Truck,
  },
  {
    label: "Çift çekim",
    body: "Kartımdan aynı sipariş için iki kez para çekildi. İkinci ödemeyi nasıl geri alabilirim?",
    icon: CreditCard,
  },
  {
    label: "Kayıp kargo",
    body: "Kargom teslim edildi görünüyor ama paket bana ulaşmadı. Ne yapmalıyım?",
    icon: PackageSearch,
  },
];

const examples = [
  [
    "Sipariş takibi",
    "Merhaba, siparişimin kargo durumunu nereden takip edebilirim?",
  ],
  ["İade ve değişim", "Merhaba, ürünümü kaç gün içinde iade edebilirim?"],
  [
    "Teknik destek",
    "Hesabıma giriş yapamıyorum. Şifremi nasıl yenileyebilirim?",
  ],
  ...scenarios.map((s) => [s.label, s.body]),
];

// This view is a browser simulation. Server-backed visitors use /customer and a
// separate restricted session. Never expose this demo as an authentication layer.
export default function Visitor(props: VisitorProps) {
  const [preview, setPreview] = useState(() => window.location.hash === "#try");
  useEffect(() => {
    const change = () => setPreview(window.location.hash === "#try");
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (preview)
    return (
      <Playground
        key={props.state.workspace.id}
        state={props.state}
        exit={props.exit}
      />
    );
  return <Conversation key={props.state.workspace.id} {...props} />;
}

function Conversation({ state, send, exit }: VisitorProps) {
  const key = "flowdesk.visitor.v1." + state.workspace.id;
  const [thread, setThread] = useState(() => {
    try {
      return sessionStorage.getItem(key) || "";
    } catch {
      return "";
    }
  });
  const [topic, setTopic] = useState(examples[1][0]);
  const [body, setBody] = useState(examples[1][1]);
  const [response, setResponse] = useState("");
  const [error, setError] = useState("");
  const [ending, setEnding] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  // The demo's sequential ticket numbers can recur after a data reset.
  const ticket = thread
    ? state.tickets.find((t) => t.id + "/" + t.messages[0]?.id === thread)
    : undefined;
  const visible =
    ticket?.messages.filter(
      (m) => m.from === "customer" || m.from === "agent",
    ) ?? [];
  const last = visible.at(-1);
  useEffect(() => {
    const original = document.title;
    document.title = state.workspace.name + " · Müşteri desteği";
    return () => {
      document.title = original;
    };
  }, [state.workspace.name]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [last?.id]);
  useEffect(() => {
    if (ticket && matchMedia("(pointer:fine)").matches)
      composer.current?.focus();
  }, [ticket?.id]);

  function remember(id: string) {
    setThread(id);
    try {
      if (id) sessionStorage.setItem(key, id);
      else sessionStorage.removeItem(key);
    } catch {
      /* Current-tab memory still works without storage. */
    }
  }

  function submit(command: Command) {
    setError("");
    try {
      const result = send(command);
      if (command.type === "new") {
        const created = result.tickets[0];
        remember(created.id + "/" + created.messages[0].id);
      }
      setResponse("");
      composer.current?.focus();
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Mesajınız gönderilemedi. Tekrar deneyin.",
      );
    }
  }

  function end() {
    remember("");
    setEnding(false);
    setResponse("");
    setError("");
    setTopic(examples[1][0]);
    setBody(examples[1][1]);
  }

  return (
    <main className="fd-visitor">
      <div className="visitor-wrap">
        <section
          className="visitor-panel"
          aria-label="Müşteri destek penceresi"
        >
          <header className="visitor-head">
            <span className="visitor-symbol">
              <Headset size={22} />
            </span>
            <div className="visitor-identity">
              <strong>{state.workspace.name}</strong>
              <span className="visitor-mode">Tarayıcı simülasyonu</span>
            </div>
            {ticket ? (
              <button
                type="button"
                className="visitor-chip"
                id="exit"
                onClick={() => setEnding(true)}
              >
                Oturumu bitir
              </button>
            ) : (
              <a
                className="visitor-tag visitor-try-link"
                href="#try"
                rel="noopener noreferrer"
                target="_blank"
              >
                <Sparkles size={14} />
                AI ile dene
              </a>
            )}
          </header>
          {error && (
            <p className="visitor-error" role="alert">
              {error}
            </p>
          )}
          {!ticket ? (
            <>
              <div className="visitor-intro">
                <h1>Nasıl yardımcı olabiliriz?</h1>
                <p>Ekibimize yazın, yanıtları bu pencereden takip edin.</p>
                <svg
                  className="visitor-art"
                  viewBox="0 0 110 94"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient
                      id="visitor-ink"
                      x1=".1"
                      y1="0"
                      x2=".6"
                      y2="1"
                    >
                      <stop stopColor="#987aff" />
                      <stop offset="1" stopColor="#6949e6" />
                    </linearGradient>
                  </defs>
                  <circle cx="55" cy="46" r="43" fill="#f6f3ff" />
                  <g transform="rotate(10 70 49)">
                    <path
                      d="M59 35h28a11 11 0 0 1 11 11v15a11 11 0 0 1-11 11h-1v10L73 72H59A11 11 0 0 1 48 61V46a11 11 0 0 1 11-11"
                      fill="#d6d0fe"
                    />
                    <path
                      d="M70 50h15m-23 9h23"
                      stroke="#fff"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </g>
                  <g transform="rotate(-11 40 39)">
                    <path
                      d="M23 16h39a12 12 0 0 1 12 12v19a12 12 0 0 1-12 12H37L21 70V59a12 12 0 0 1-10-12V28a12 12 0 0 1 12-12"
                      fill="url(#visitor-ink)"
                    />
                    <path
                      d="M28 38h1m12 0h1m12 0h1"
                      stroke="#fff"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                  </g>
                  <path
                    d="m93 6 2.3 6.4L102 15l-6.7 2.6L93 24l-2.3-6.4L84 15l6.7-2.6Z"
                    fill="#b9a7ff"
                  />
                </svg>
              </div>
              <form
                id="start"
                className="visitor-start"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fields = new FormData(e.currentTarget);
                  submit({
                    type: "new",
                    channel: "Web",
                    name: fields.get("name"),
                    email: fields.get("email"),
                    subject: topic,
                    body,
                  });
                }}
              >
                <div className="visitor-fields">
                  <label>
                    Adınız ve soyadınız
                    <input
                      name="name"
                      maxLength={120}
                      required
                      defaultValue="Deniz Kaya"
                    />
                  </label>
                  <label>
                    E-posta adresiniz
                    <input
                      type="email"
                      name="email"
                      required
                      maxLength={254}
                      defaultValue="deniz@example.test"
                    />
                  </label>
                </div>
                <div>
                  <label>
                    Konu
                    <input
                      name="subject"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      maxLength={250}
                      required
                      placeholder="Kısaca belirtin"
                    />
                  </label>
                  <div
                    className="visitor-topics"
                    role="group"
                    aria-label="Örnek mesajlar"
                  >
                    {examples.map(([title, text]) => (
                      <button
                        key={title}
                        className="visitor-chip"
                        type="button"
                        aria-pressed={topic === title && body === text}
                        onClick={() => {
                          setTopic(title);
                          setBody(text);
                        }}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                </div>
                <label>
                  Mesajınız
                  <textarea
                    name="body"
                    rows={3}
                    maxLength={6000}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    required
                    placeholder="Talebinizi buraya yazın…"
                  />
                </label>
                <button className="visitor-send" type="submit">
                  Görüşmeyi başlat
                </button>
                <p>
                  Bu demo yalnızca bu tarayıcıda çalışır. Lütfen örnek bilgiler
                  kullanın.
                </p>
              </form>
            </>
          ) : (
            <div className="visitor-thread">
              <strong id="subject">
                #{ticket.id} · {ticket.subject}
              </strong>
              <p role="status" id="status">
                {ticket.status === "resolved"
                  ? "Çözüldü. Bir mesajla görüşmeyi yeniden açabilirsiniz."
                  : last?.from === "customer"
                    ? "Diğer sekmedeki destek panelinden yanıt verin. Yanıtınız burada görünecek."
                    : "Destek ekibi yanıt verdi."}
              </p>
              <div
                ref={log}
                id="messages"
                className="visitor-log"
                role="log"
                aria-label="Görüşme"
              >
                {visible.map((message) => (
                  <article key={message.id} data-from={message.from}>
                    <p>{message.body}</p>
                    <small>
                      {message.from === "customer" ? "Siz" : "Destek ekibi"} ·{" "}
                      <time dateTime={message.at}>{clock(message.at)}</time>
                    </small>
                  </article>
                ))}
              </div>
              <form
                className="visitor-reply"
                id="reply"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (response.trim())
                    submit({
                      type: "message",
                      from: "customer",
                      id: ticket.id,
                      body: response,
                    });
                }}
              >
                <textarea
                  ref={composer}
                  name="body"
                  rows={1}
                  aria-label="Mesajınız"
                  value={response}
                  required
                  maxLength={6000}
                  placeholder="Mesajınızı yazın…"
                  onChange={(e) => setResponse(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <button
                  type="submit"
                  className="visitor-send"
                  disabled={!response.trim()}
                  aria-label="Gönder"
                >
                  <Send size={19} />
                </button>
              </form>
            </div>
          )}
        </section>
        <footer className="visitor-footer">
          {ticket ? (
            <a
              className="visitor-tag visitor-try-link"
              href="#try"
              rel="noopener noreferrer"
              target="_blank"
            >
              <Sparkles size={14} />
              AI ile dene
            </a>
          ) : (
            <Logo />
          )}
          <button type="button" onClick={exit}>
            <PanelsTopLeft size={15} />
            Destek paneline dön
          </button>
        </footer>
        {ending && (
          <Modal title="Oturumu bitirelim mi?" close={() => setEnding(false)}>
            <p>
              Bu sekmedeki görüşme kapanır. Mesajlarınız demo panelinde kalır.
            </p>
            <div className="visitor-actions">
              <button className="btn" onClick={() => setEnding(false)}>
                Vazgeç
              </button>
              <button className="btn primary" onClick={end}>
                Oturumu bitir
              </button>
            </div>
          </Modal>
        )}
      </div>
    </main>
  );
}

// Preview exchanges only exist in this component. They never call send(), the
// storage adapter, the approval workflow, or any external provider.
type Trial = {
  question: string;
  answer: NonNullable<Ticket["ai"]>;
  articles: Article[];
};

function followUps(turn: Trial) {
  if (turn.answer.intent === "Sohbet" || turn.answer.intent === "Selamlama")
    return ["Kargo ücreti nedir?", "İade süresi nedir?"];
  const topic = (turn.answer.intent + " " + turn.question).toLocaleLowerCase(
    "tr",
  );
  if (/kargo ücreti/.test(topic))
    return ["Sepetim 850 TL.", "Peki ya 1.200 TL?"];
  if (/teslim edildi|kayıp|ulaşmadı/.test(topic))
    return ["Bulamadım, komşularıma da sordum.", "Sipariş numaram NS-4821."];
  if (/iki kez|çift|mükerrer/.test(topic))
    return ["İkisi de kesinleşti.", "İkincisi provizyonda."];
  if (/iptal|gecik/.test(topic))
    return ["Sipariş numaram NS-4821.", "Ücret iadesi ne kadar sürer?"];
  if (/iade|değişim|geri ödeme/.test(topic))
    return ["İade kodunu nasıl alırım?", "Param ne zaman yatar?"];
  if (/şifre|parola|hesap/.test(topic))
    return ["Hâlâ e-posta gelmedi.", "Bağlantı çalışmıyor."];
  if (/kargo|teslim/.test(topic))
    return ["Takip numaramı nasıl bulurum?", "Peki ya ücreti?"];
  return ["Siparişimi nasıl takip ederim?", "Teşekkür ederim."];
}

function Playground({ state, exit }: Pick<VisitorProps, "state" | "exit">) {
  const [turns, setTurns] = useState<Trial[]>([]);
  const [text, setText] = useState("");
  const [error, warn] = useState("");
  const [reset, askReset] = useState(false);
  const stream = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = turns.at(-1);
  useEffect(() => {
    const title = document.title;
    document.title = "AI ile dene · FlowDesk AI";
    return () => {
      document.title = title;
    };
  }, []);
  useEffect(() => {
    if (!latest || !stream.current) return;
    const node = stream.current;
    // Keep the start of long answers in view, especially on small screens.
    const row = node.lastElementChild?.querySelector(".try-answer");
    node.scrollTop = row
      ? row.getBoundingClientRect().top -
        node.getBoundingClientRect().top +
        node.scrollTop -
        14
      : node.scrollHeight;
  }, [latest]);

  function ask(raw: string) {
    const question = raw.trim();
    if (!question) return;
    const timestamp = new Date().toISOString();
    const messages: Ticket["messages"] = [];
    for (const turn of turns) {
      messages.push({
        id: String(messages.length),
        from: "customer",
        body: turn.question,
        at: timestamp,
      });
      messages.push({
        id: String(messages.length),
        from: "agent",
        body: turn.answer.draft,
        at: timestamp,
      });
    }
    messages.push({
      id: String(messages.length),
      from: "customer",
      body: question,
      at: timestamp,
    });
    const alias = nameInPreview([...turns.map((t) => t.question), question]);
    const ticket: Ticket = {
      id: "private-preview",
      subject: (turns[0]?.question ?? question).slice(0, 250),
      name: alias,
      email: "deniz@example.test",
      channel: "Web",
      department: state.departments[0],
      status: "open",
      priority: "normal",
      assignee: "",
      unread: false,
      tasks: [],
      messages,
    };
    try {
      // Restrict inference to an ephemeral thread and a copy of its knowledge.
      // The assistant's usage counter must not pollute workspace reporting.
      const trial = structuredClone({ ...state, tickets: [ticket] });
      draft(trial, trial.tickets[0]);
      const answer =
        trial.tickets[0].ai &&
        (conversationalReply(turns, question, alias) ?? trial.tickets[0].ai);
      if (!answer) {
        warn(
          "Bu departmanda etkin bir asistan yok. Destek panelinden bir asistan etkinleştirin.",
        );
        return;
      }
      const articles = trial.articles.filter((article) =>
        answer.sources.includes(article.id),
      );
      setTurns((prev) => [...prev, { question, answer, articles }]);
      setText("");
      warn("");
      if (matchMedia("(pointer:fine)").matches) input.current?.focus();
    } catch {
      warn("Bu soru için taslak hazırlanamadı. Lütfen tekrar deneyin.");
    }
  }

  return (
    <main className="fd-visitor">
      <div className="visitor-wrap try-wrap">
        <section className="visitor-panel try-panel" aria-label="AI ile dene">
          <header className="visitor-head">
            <span className="visitor-symbol">
              <Sparkles size={21} />
            </span>
            <div className="visitor-identity">
              <strong>AI ile dene</strong>
              <span className="visitor-mode">
                Özel önizleme · {state.workspace.name}
              </span>
            </div>
            {latest ? (
              <button
                type="button"
                className="visitor-chip try-new"
                onClick={() => askReset(true)}
              >
                <RefreshCw size={13} />
                Yeni sohbet
              </button>
            ) : (
              <span className="visitor-tag">Yerel</span>
            )}
          </header>
          <div
            className="try-space"
            id="try-chat"
            ref={stream}
            role="log"
            aria-label="Deneme sohbeti"
          >
            {latest ? (
              turns.map((turn, i) => <TrialMessages key={i} turn={turn} />)
            ) : (
              <div className="try-start">
                <h1>Asistana bir soru sorun</h1>
                <p>
                  Örnek bir soru seçin veya kendi sorunuzla başlayın. Yanıtın
                  dayandığı belgeleri de inceleyebilirsiniz.
                </p>
                <div className="try-grid">
                  {scenarios.map(({ label, body, icon: Icon }) => (
                    <button
                      className="try-example"
                      key={label}
                      type="button"
                      aria-label={label}
                      onClick={() => ask(body)}
                    >
                      <span>
                        <Icon size={17} />
                        {label}
                      </span>
                      <span>{body}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {error && (
            <p className="visitor-error" role="alert">
              {error}
            </p>
          )}
          {latest && !text && (
            <div
              className="try-suggestions"
              role="group"
              aria-label="Takip sorusu önerileri"
            >
              {followUps(latest)
                .filter((q) => !turns.some((turn) => turn.question === q))
                .map((q) => (
                  <button
                    className="visitor-chip"
                    type="button"
                    key={q}
                    onClick={() => {
                      setText(q);
                      input.current?.focus();
                    }}
                  >
                    {q}
                  </button>
                ))}
            </div>
          )}
          <form
            className="visitor-reply"
            id="try-form"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <textarea
              ref={input}
              name="body"
              rows={text.length > 65 ? 3 : 1}
              maxLength={6000}
              aria-label="Mesajınız"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                latest ? "Bir takip sorusu yazın…" : "Sorunuzu yazın…"
              }
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              type="submit"
              className="visitor-send"
              disabled={!text.trim()}
              aria-label="Gönder"
            >
              <Send size={19} />
            </button>
          </form>
          <p className="try-privacy">
            Sohbetiniz bu sekmede kalır. Gerçek müşteri bilgilerini paylaşmayın.
          </p>
        </section>
        <footer className="visitor-footer">
          <Logo />
          <button type="button" onClick={exit}>
            <PanelsTopLeft size={15} />
            Destek paneline dön
          </button>
        </footer>
        {reset && (
          <Modal
            title="Yeni sohbet başlatılsın mı?"
            close={() => askReset(false)}
          >
            <p>Bu denemedeki sorular ve yanıtlar silinecek.</p>
            <div className="visitor-actions">
              <button className="btn" onClick={() => askReset(false)}>
                Vazgeç
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  setTurns([]);
                  setText("");
                  warn("");
                  askReset(false);
                }}
              >
                Yeni sohbet başlat
              </button>
            </div>
          </Modal>
        )}
      </div>
    </main>
  );
}

function TrialMessages({ turn }: { turn: Trial }) {
  const { answer } = turn;
  const sources = citedPassages(answer, turn.articles);
  return (
    <article className="try-turn">
      <p className="try-question">{turn.question}</p>
      <section className="try-answer" aria-label="Yanıt taslağı">
        <div className="try-answer-head">
          <Sparkles size={15} />
          <strong>Yanıt taslağı</strong>
          <Confidence level={answer.confidence} />
        </div>
        <p>{answer.draft}</p>
        {answer.handoff && (
          <small>
            <CircleHelp size={14} />
            Ekip incelemesi gerekiyor.
          </small>
        )}
        {sources.map(({ article, quotes }) => (
          <details key={article.id} className="try-source">
            <summary>
              <FileText size={14} />
              <span>{article.title}</span>
              <ChevronDown size={15} />
            </summary>
            {quotes.length ? (
              quotes.map((q) => <blockquote key={q}>“{q}”</blockquote>)
            ) : (
              <p>{article.body}</p>
            )}
          </details>
        ))}
      </section>
    </article>
  );
}
