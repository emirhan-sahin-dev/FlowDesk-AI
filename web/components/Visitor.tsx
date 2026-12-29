"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ShoppingBag,
  ArrowRight,
  LoaderCircle,
  CreditCard,
  FileText,
  PackageSearch,
  PanelsTopLeft,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Truck,
} from "lucide-react";
import { nameInPreview, conversationalReply } from "../preview-memory";
import { samples, orderTurn, type OrderState } from "../trial-orders";
import { unchangedPolicies, cloudInput, enhance, fold } from "../trial-answers";
import { draft } from "../sandbox";
import Conversation from "./Conversation";
import { citedPassages } from "./AssistantDetails";
import type { Article, Command, State, Ticket } from "../types";
import { Logo, Modal } from "./Common";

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

type Trial = {
  question: string;
  answer: NonNullable<Ticket["ai"]>;
  articles: Article[];
  suggestions?: string[];
  shareable?: boolean;
};

function followUps(turn: Trial) {
  if (turn.suggestions) return turn.suggestions;
  if (turn.answer.intent === "Teşekkür") return [];
  if (turn.answer.intent === "Canlı destek") return ["Müşteri ekranını aç"];
  if (turn.answer.sources.includes("d10"))
    return ["Fotoğrafta neler görünmeli?", "İade süresi nedir?"];
  if (turn.answer.sources.includes("d8"))
    return /kesinleşti|provizyonda/i.test(turn.question)
      ? ["Teşekkür ederim."]
      : ["İkisi de kesinleşti.", "İkincisi provizyonda."];
  if (turn.answer.sources.includes("d9"))
    return /sordum|bulamadım/.test(turn.question)
      ? ["Teslimat kaydını nasıl kontrol edebilirim?"]
      : ["Bulamadım, komşularıma da sordum.", "Paketi buldum."];

  if (turn.answer.intent === "Sohbet" || turn.answer.intent === "Selamlama")
    return ["Kargo ücreti nedir?", "İade süresi nedir?"];
  const topic = (turn.answer.intent + " " + turn.question).toLocaleLowerCase(
    "tr",
  );
  if (/kargo ücreti/.test(topic))
    return /[0-9]/.test(turn.question)
      ? ["200 TL daha eklersem?", "Peki ya 1.200 TL?"]
      : ["Sepetim 850 TL.", "Peki ya 1.200 TL?"];
  if (/teslim edildi|kayıp|ulaşmadı/.test(topic))
    return ["Bulamadım, komşularıma da sordum.", "Sipariş numaram NS-4821."];
  if (/iki kez|çift|mükerrer/.test(topic))
    return ["İkisi de kesinleşti.", "İkincisi provizyonda."];
  if (/iptal|gecik/.test(topic))
    return ["Sipariş numaram NS-4821.", "Ücret iadesi ne kadar sürer?"];
  if (turn.answer.sources.includes("d3") && /iade/.test(topic))
    return ["İade kodunu nasıl alırım?", "Param ne zaman yatar?"];
  if (
    /param|ücret iadesi|geri ödeme/.test(topic) &&
    /yolladım|gönderdim|yatmadı|onaylandı/.test(topic)
  )
    return ["İade onaylandı ama 8 iş günü geçti.", "Hangi karta geri ödenir?"];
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
  const [order, setOrder] = useState<OrderState>({});
  const [pick, picking] = useState(false);
  const [pending, setPending] = useState("");
  const busy = useRef<AbortController | null>(null);
  const standard = unchangedPolicies(state);
  const hosted =
    standard &&
    window.location.protocol === "https:" &&
    document
      .querySelector('meta[name="flowdesk-mode"]')
      ?.getAttribute("content") === "hybrid";
  const [hybrid, setHybrid] = useState(true);
  useEffect(
    () => () => {
      busy.current?.abort();
      busy.current = null;
    },
    [],
  );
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
    if ((!latest && !pending) || !stream.current) return;
    const node = stream.current;
    // Keep the start of long answers in view, especially on small screens.
    const row = node.lastElementChild?.querySelector(".try-answer");
    node.scrollTop = row
      ? row.getBoundingClientRect().top -
        node.getBoundingClientRect().top +
        node.scrollTop -
        14
      : node.scrollHeight;
  }, [latest, pending]);

  async function ask(raw: string, choose?: number) {
    const question = raw.trim();
    if (!question || busy.current) return;
    if (
      /(?:[0-9][ .-]?){10,}|\b(?:cvv|cvc|sifrem|parolam|otp|dogrulama kodum|iban)\b\s*(?:tr|ise )?\d+/i.test(
        fold(question),
      ) ||
      question.includes("@")
    ) {
      warn(
        "Güvenliğiniz için özel bilgileri çıkarıp tekrar deneyin. Deneme için örnek siparişleri kullanabilirsiniz.",
      );
      return;
    }
    const sample = standard ? orderTurn(order, question, choose) : undefined;
    const context = turns.filter((t) => t.answer.model !== "sample").slice(-10);
    const timestamp = new Date().toISOString();
    const messages: Ticket["messages"] = [];
    for (const turn of context) {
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
      subject: (context[0]?.question ?? question).slice(0, 250),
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
      let answer =
        trial.tickets[0].ai &&
        (sample?.answer ??
          conversationalReply(turns, question, alias) ??
          trial.tickets[0].ai);
      if (!answer) {
        warn(
          "Bu departmanda etkin bir asistan yok. Destek panelinden bir asistan etkinleştirin.",
        );
        return;
      }
      const shareable = !!(
        hosted &&
        hybrid &&
        !sample &&
        !["Sohbet", "Selamlama", "Teşekkür"].includes(answer.intent) &&
        !nameInPreview([question]) &&
        order.selected === undefined
      );
      const history: string[] = [];
      for (const turn of turns.slice(-3).reverse()) {
        if (!turn.shareable) break;
        history.unshift(turn.question);
      }
      const questions = shareable
        ? cloudInput(question, history, answer)
        : undefined;
      if (questions) {
        const controller = new AbortController();
        busy.current = controller;
        setPending(question);
        setText("");
        warn("");
        const deadline = setTimeout(() => controller.abort(), 11500);
        try {
          answer = await enhance(questions, answer, controller.signal);
        } catch {
          /* A complete local answer is already available. */
        } finally {
          clearTimeout(deadline);
        }
        if (busy.current !== controller) return;
        busy.current = null;
        setPending("");
      }
      if (answer.intent === "Canlı destek")
        answer = {
          ...answer,
          draft:
            "Bu özel sohbeti temsilciler göremez. Müşteri ekranını açıp görüşmeyi başlattıktan sonra “Temsilciye bağlan”ı seçebilirsiniz. Buradaki yazışmalarınız aktarılmaz.",
        };
      const final = answer;
      const articles = trial.articles.filter((a) =>
        final.sources.includes(a.id),
      );
      setOrder(sample?.session ?? { ...order, pending: undefined });
      setTurns((prev) => [
        ...prev,
        {
          question,
          answer: final,
          articles,
          suggestions: sample?.suggestions,
          shareable,
        },
      ]);
      setText("");
      warn("");
      if (matchMedia("(pointer:fine)").matches) input.current?.focus();
    } catch {
      warn("Yanıt hazırlanamadı. Lütfen tekrar deneyin.");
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
              <strong>{state.workspace.name}</strong>
              <span className="visitor-mode">AI destek asistanı · Demo</span>
            </div>
            {standard && (latest || pending) && (
              <button
                className="visitor-chip try-new"
                type="button"
                disabled={!!pending}
                onClick={() => picking(true)}
                aria-label="Örnek siparişler"
              >
                <ShoppingBag size={15} />
                {order.selected === undefined
                  ? "Siparişler"
                  : samples[order.selected].id}
              </button>
            )}
            {latest || pending ? (
              <button
                type="button"
                className="visitor-chip try-new"
                onClick={() => askReset(true)}
              >
                <RefreshCw size={13} />
                Yeni sohbet
              </button>
            ) : (
              <span className="visitor-tag">
                {hosted && hybrid ? "Akıllı mod" : "Yerel"}
              </span>
            )}
          </header>
          <div
            className="try-space"
            id="try-chat"
            ref={stream}
            role="log"
            aria-label="Deneme sohbeti"
          >
            {latest || pending ? (
              <>
                {turns.map((turn, i) => (
                  <TrialMessages key={i} turn={turn} />
                ))}
                {pending && (
                  <article className="try-turn">
                    <p className="try-question">{pending}</p>
                    <div className="try-answer try-progress" role="status">
                      <LoaderCircle className="spin" size={15} />
                      Yanıt hazırlanıyor…
                      <button
                        type="button"
                        onClick={() => busy.current?.abort()}
                      >
                        Yerel yanıtı göster
                      </button>
                    </div>
                  </article>
                )}
              </>
            ) : (
              <div className="try-start">
                <h1>Nasıl yardımcı olabilirim?</h1>
                <p>
                  Aklınızdaki soruyu yazın veya bir sipariş seçin. Kargoyu
                  birlikte takip edebilir, iade kodu oluşturabiliriz.
                </p>
                {standard && (
                  <button
                    type="button"
                    className="try-shop"
                    onClick={() => picking(true)}
                  >
                    <ShoppingBag size={21} />
                    <span>
                      <strong>Örnek siparişlerim</strong>
                      <small>3 ürün · Takip, iptal ve iade</small>
                    </span>
                    <ArrowRight size={18} />
                  </button>
                )}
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
          {latest && !text && !pending && (
            <div
              className="try-suggestions"
              role="group"
              aria-label="Takip sorusu önerileri"
            >
              {followUps(latest)
                .filter(
                  (q) =>
                    latest.suggestions ||
                    !turns.slice(-3).some((turn) => turn.question === q),
                )
                .map((q) => (
                  <button
                    className="visitor-chip"
                    type="button"
                    key={q}
                    onClick={() => {
                      if (q === "Müşteri ekranını aç") {
                        window.location.hash = "#customer";
                        return;
                      }
                      if (latest.suggestions) {
                        void ask(q);
                        return;
                      }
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
              readOnly={!!pending}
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
              disabled={!!pending || !text.trim()}
              aria-label="Gönder"
            >
              <Send size={19} />
            </button>
          </form>
          <div className="try-privacy">
            {hosted && order.selected === undefined && (
              <label className="try-hybrid">
                <input
                  type="checkbox"
                  checked={hybrid}
                  disabled={!!pending}
                  onChange={(e) => setHybrid(e.target.checked)}
                />
                Karmaşık sorularda OpenAI desteği
              </label>
            )}
            {hosted && hybrid && order.selected === undefined
              ? "Seçili sorular Netlify üzerinden OpenAI’a iletilir. Kişisel bilgi yazmayın."
              : order.selected !== undefined
                ? "Örnek sipariş · İşlemler yalnızca bu sohbette geçerli."
                : "Sohbet cihazınızda kalır. Gerçek müşteri bilgilerini paylaşmayın."}
          </div>
        </section>
        <footer className="visitor-footer">
          <Logo />
          <button type="button" onClick={exit}>
            <PanelsTopLeft size={15} />
            Destek paneline dön
          </button>
        </footer>
        {pick && (
          <Modal title="Örnek siparişlerim" close={() => picking(false)}>
            <p>Bir ürün seçin. İşlemler yalnızca bu denemede geçerli.</p>
            <div className="try-orders">
              {samples.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => {
                    picking(false);
                    void ask(item.product + " siparişim ne durumda?", index);
                  }}
                >
                  <span>
                    <strong>{item.product}</strong>
                    <small>
                      {item.id} · {item.detail}
                    </small>
                  </span>
                  <span>
                    <b>{item.amount}</b>
                    <small>
                      {index === 2 && order.code
                        ? "İade kodu hazır"
                        : index === 0 && order.requested
                          ? "Onay bekliyor"
                          : item.stage}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            {order.selected !== undefined && (
              <button
                className="visitor-chip"
                type="button"
                onClick={() => {
                  picking(false);
                  setOrder({
                    ...order,
                    selected: undefined,
                    pending: undefined,
                  });
                }}
              >
                Genel sohbete dön
              </button>
            )}
          </Modal>
        )}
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
                  busy.current?.abort();
                  busy.current = null;
                  setPending("");
                  setOrder({});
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
      <section className="try-answer" aria-label="Asistan yanıtı">
        <p>{answer.draft}</p>
        {answer.model === "sample" && (
          <span className="try-meta">Örnek sipariş</span>
        )}
        {answer.model.startsWith("gpt-") && (
          <span className="try-meta">OpenAI destekli yanıt</span>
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
