import { ReactNode, useId, useEffect, useRef } from "react";
import { Globe, Mail, Camera, X, Sparkles, MessagesSquare } from "lucide-react";
import type { Ticket, State } from "../types";
export const labels = {
  open: "Açık",
  pending: "Beklemede",
  resolved: "Çözüldü",
};
export const levels = { normal: "Normal", high: "Yüksek", urgent: "Acil" };
export const channels = ["Web", "E-posta", "Instagram", "WhatsApp"] as const;
export const last = (t: Ticket) => t.messages[t.messages.length - 1];
export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
  });
export function dateText(iso: string) {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return "Bugün";
  return d.toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
export function relative(iso: string) {
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  return mins < 1
    ? "Şimdi"
    : mins < 60
      ? mins + " dk"
      : mins < 1440
        ? Math.floor(mins / 60) + " sa"
        : Math.floor(mins / 1440) + " gün";
}
export function Logo() {
  const brand = useId();
  return (
    <span className="logo">
      <svg
        viewBox="0 0 36 36"
        width="34"
        height="34"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={brand} x1="0" y1="0" x2=".8" y2="1">
            <stop stopColor="#b9a5ff" />
            <stop offset="1" stopColor="#7652ff" />
          </linearGradient>
        </defs>
        <rect width="36" height="36" rx="11" fill={"url(#" + brand + ")"} />
        <path
          d="M9 27V12a3 3 0 0 1 3-3h16l-3.6 4.8H14.1V22L9 27Z"
          fill="white"
        />
        <path d="M16.5 17H25l-3.5 4.8h-5z" fill="#efeaff" />
      </svg>
      <span>
        FlowDesk <em>AI</em>
      </span>
    </span>
  );
}
export function Channel({
  name,
  size = 15,
}: {
  name: Ticket["channel"];
  size?: number;
}) {
  if (name === "WhatsApp")
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="currentColor"
        aria-label={name}
      >
        <path
          d="M12 2a9.7 9.7 0 0 0-8.5 14.4L2 22l5.8-1.5A9.75 9.75 0 1 0 12 2Zm0 1.8A8 8 0 1 1 8 18.7l-3.5.9 1-3.4A8 8 0 0 1 12 3.8ZM8.3 7c-.6 0-1.5 1.1-1.5 2.2 0 2.5 4.1 7.3 7.9 7.3 1.5 0 2.7-1.5 2.4-2.4l-2.6-1.3-1.1 1.3c-1.6-.4-3.2-2.1-3.6-3.2l.9-1.3L9.4 7Z"
          fillRule="evenodd"
        />
      </svg>
    );
  const I = name === "Instagram" ? Camera : name === "Web" ? Globe : Mail;
  return <I size={size} aria-label={name} />;
}
const colors = [
  ["#e0e7ff", "#4552ac"],
  ["#d7f2e9", "#187766"],
  ["#fae3f1", "#aa427d"],
  ["#dcebfc", "#3369aa"],
  ["#fce5d1", "#a55724"],
  ["#e8e0fc", "#6f4bc0"],
  ["#ffdee0", "#b14a59"],
];
export function Avatar({
  name,
  size = 38,
  channel,
}: {
  name: string;
  size?: number;
  channel?: Ticket["channel"];
}) {
  const idx = [
    "Derya",
    "Mert",
    "İrem",
    "Can",
    "Zeynep",
    "Burak",
    "Aslı",
  ].indexOf(name.split(" ")[0]);
  const [background, color] =
    colors[idx >= 0 ? idx : name.charCodeAt(0) % colors.length] || colors[0];
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.34,
        background,
        color,
      }}
    >
      {name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((s) => s[0])
        .join("")
        .toLocaleUpperCase("tr")}
      {channel && (
        <i className={"channel c" + channels.indexOf(channel)}>
          <Channel name={channel} size={12} />
        </i>
      )}
    </span>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className="fd-dialog"
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Kapat"
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty-fd">
      <MessagesSquare size={30} />
      {children}
    </div>
  );
}
export function DemoGuide({
  state,
  onStart,
  reset,
}: {
  state: State;
  onStart: () => void;
  reset?: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="guide-callout">
        <Sparkles size={20} />
        <span>
          {state.mode === "offline"
            ? "Bu tarayıcı demosunda değişiklikler cihazında saklanır. Yanıtlar yerel kurallar ve örnek belgelerle hazırlanır. Sunucu, PDF işleme ve harici bağlantılar tam sürümde çalışır."
            : state.mode === "demo"
              ? "Yerel asistan, yanıtları bilgi bankasındaki metinlerden hazırlar. Model API’si kullanılmaz."
              : "Bu çalışma alanında model bağlantısı etkin."}
        </span>
      </div>
      <p>
        <b>1. Müşteri gibi yaz.</b> Yeni talep açıp “Siparişimi kaç gün içinde
        iade edebilirim?” diye sor.
      </p>
      <p>
        <b>2. Kaynağı doğrula.</b> Asistan panelinde önerinin dayandığı belgeyi
        aç. Taslağı düzenleyip gönder.
      </p>
      <p>
        <b>3. Süreci tamamla.</b> Ekibe bir iç not bırak veya görevi tamamlayıp
        talebi çöz. WhatsApp ve Instagram örnek kanal etiketleridir. Web
        sohbetine verdiğiniz yanıtlar müşteri sekmesinde görünür.
      </p>
      {state.customerChat !== false && (
        <a
          className="btn"
          href={state.mode === "offline" ? "#customer" : "/customer"}
          target="_blank"
          rel="noreferrer"
        >
          Müşteri sohbetini ayrı sekmede aç
        </a>
      )}
      <button className="btn primary" onClick={onStart}>
        Yeni talep dene
      </button>
      {reset && (
        <button className="btn" onClick={reset}>
          Örnek verileri sıfırla
        </button>
      )}
    </div>
  );
}
