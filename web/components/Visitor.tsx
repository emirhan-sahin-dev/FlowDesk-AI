"use client";

import { useEffect, useRef, useState } from "react";
import { Headset, PanelsTopLeft, Send } from "lucide-react";
import type { Command, State } from "../types";
import { clock, Logo, Modal } from "./Common";

type VisitorProps = {
  state: State;
  send: (command: Command) => State;
  exit: () => void;
};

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
];

// This view is a browser simulation. Server-backed visitors use /customer and a
// separate restricted session. Never expose this demo as an authentication layer.
export default function Visitor(props: VisitorProps) {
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
              <span className="visitor-tag">Demo</span>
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
          <Logo />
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
