"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowDown,
  BookOpen,
  Bot,
  Check,
  ChevronRight,
  Clock3,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Flag,
  Info,
  Inbox,
  Layers3,
  ListChecks,
  MessageCircle,
  Network,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Webhook,
  Workflow,
  X,
} from "lucide-react";
import type {
  Actions,
  Agent,
  Article,
  Command,
  Member,
  Rule,
  Tool,
} from "../types";

type ToolProps = Actions & { page: Tool };
type Close = () => void;
type DialogProps = {
  title: string;
  close: Close;
  children: ReactNode;
  busy?: boolean;
};

export default function Tools(props: ToolProps) {
  const Page = {
    knowledge: Knowledge,
    agents: Agents,
    rules: Rules,
    settings: Settings,
  }[props.page];
  return (
    <section className="fd-tools">
      <div className="ft-page">
        <Page key={props.state.workspace.id} {...props} />
      </div>
    </section>
  );
}

function Heading({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <div className="ft-head">
      <div>
        <h2 className="ft-title">{title}</h2>
        <p className="ft-sub">{detail}</p>
      </div>
      {children && <div className="ft-actions">{children}</div>}
    </div>
  );
}

function Notice({
  children,
  warning,
}: {
  children: ReactNode;
  warning?: boolean;
}) {
  return (
    <div
      role={warning ? "alert" : undefined}
      className={"ft-note" + (warning ? " is-warning" : "")}
    >
      {warning ? <AlertCircle size={16} /> : <Info size={16} />}
      <span>{children}</span>
    </div>
  );
}

function Empty({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="ft-empty">
      <span className="ft-mark">{icon}</span>
      <h2 className="ft-heading">{title}</h2>
      <p className="ft-sub">{children}</p>
    </div>
  );
}

function Modal({ title, close, busy, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="ft-dialog"
      ref={ref}
      aria-labelledby={label}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="ft-bar">
        <h2 className="ft-heading" id={label}>
          {title}
        </h2>
        <button
          type="button"
          className="ft-icon"
          aria-label="Kapat"
          disabled={busy}
          onClick={close}
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Toggle({
  label,
  checked,
  change,
  disabled,
}: {
  label: string;
  checked: boolean;
  change: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="ft-switch"
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => change(!checked)}
    />
  );
}

class InputError extends Error {}

function useSave({ act, notify }: Actions) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (
    command: Command | (() => Promise<boolean>),
    success: string,
    done?: Close,
  ) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const ok = await (typeof command === "function"
        ? command()
        : act(command));
      if (ok) {
        done?.();
        notify(success);
      } else
        setError("İşlem tamamlanamadı. Bilgileri kontrol edip tekrar deneyin.");
    } catch (problem) {
      setError(
        problem instanceof InputError
          ? problem.message
          : "Sunucuya bağlanılamadı. Lütfen tekrar deneyin.",
      );
    } finally {
      setBusy(false);
    }
  };
  return { save, busy, error, setError };
}

function Controls({
  busy,
  close,
  label = "Kaydet",
  remove,
  invalid,
}: {
  busy: boolean;
  close: Close;
  label?: string;
  remove?: Close;
  invalid?: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="ft-bottom">
      {remove && !confirm && (
        <button
          type="button"
          className="ft-btn is-danger"
          disabled={busy}
          onClick={() => setConfirm(true)}
        >
          <Trash2 size={15} />
          Sil
        </button>
      )}
      {remove && confirm ? (
        <>
          <span className="ft-meta">Bu işlem geri alınamaz.</span>
          <div className="ft-actions">
            <button
              type="button"
              className="ft-btn"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Vazgeç
            </button>
            <button
              type="button"
              className="ft-btn is-danger"
              disabled={busy}
              onClick={remove}
            >
              Kalıcı olarak sil
            </button>
          </div>
        </>
      ) : (
        <div className="ft-actions" style={{ marginInlineStart: "auto" }}>
          <button
            type="button"
            className="ft-btn"
            disabled={busy}
            onClick={close}
          >
            Vazgeç
          </button>
          <button
            type="submit"
            className="ft-btn is-primary"
            disabled={busy || invalid}
          >
            {busy ? "İşleniyor…" : label}
          </button>
        </div>
      )}
    </div>
  );
}

function Knowledge(props: Actions) {
  const { state } = props;
  const admin = state.me.role === "admin";
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("recent");
  const [current, setCurrent] = useState<Article | "add" | "upload" | null>(
    null,
  );
  const term = query.trim().toLocaleLowerCase("tr");
  const items = state.articles
    .filter((a) =>
      (a.title + " " + a.body).toLocaleLowerCase("tr").includes(term),
    )
    .sort((a, b) =>
      order === "recent"
        ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
        : a.title.localeCompare(b.title, "tr"),
    );
  const close = () => setCurrent(null);
  return (
    <>
      <Heading
        title="Kaynak belgeler"
        detail="Asistanın yanıt hazırlarken başvurabileceği belgeleri yönetin."
      >
        {admin && (
          <>
            <button className="ft-btn" onClick={() => setCurrent("upload")}>
              <Upload size={16} />
              Dosya yükle
            </button>
            <button
              className="ft-btn is-primary"
              onClick={() => setCurrent("add")}
            >
              <Plus size={17} />
              Yeni belge
            </button>
          </>
        )}
      </Heading>
      <section className="ft-card">
        <div className="ft-bar ft-shelf">
          <div className="ft-search">
            <Search size={17} />
            <input
              type="search"
              className="ft-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Belgelerde ara"
              placeholder="Başlık veya içerik ara"
            />
          </div>
          <select
            className="ft-input"
            aria-label="Belge sıralaması"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            <option value="recent">Son güncellenen</option>
            <option value="title">Başlık (A–Z)</option>
          </select>
        </div>
        <div className="ft-article ft-columns">
          <span>Belge adı · {items.length}</span>
          <span>Uzunluk</span>
          <span>Son güncelleme</span>
        </div>
        {items.map((a) => (
          <button
            className="ft-article"
            key={a.id}
            onClick={() => setCurrent(a)}
          >
            <span className="ft-line">
              <span className="ft-mark">
                <FileText size={19} />
              </span>
              <span className="ft-grow">
                <span className="ft-clip ft-name">{a.title}</span>
                <span className="ft-clip ft-meta">{a.body}</span>
              </span>
            </span>
            <span className="ft-meta">
              {a.body.trim().split(/\s+/).length.toLocaleString("tr")} kelime
            </span>
            <time className="ft-meta" dateTime={a.updatedAt}>
              {new Date(a.updatedAt).toLocaleDateString("tr", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </time>
            <ChevronRight size={16} />
          </button>
        ))}
        {!items.length && (
          <Empty
            icon={term ? <Search /> : <BookOpen />}
            title={term ? "Eşleşen belge yok" : "Henüz belge yok"}
          >
            {term
              ? "Başka bir kelimeyle aramayı deneyin."
              : "İlk belge için teslimat şartları veya iade politikasını ekleyebilirsiniz."}
          </Empty>
        )}
      </section>
      {current === "upload" ? (
        <UploadModal {...props} close={close} />
      ) : (
        current && (
          <ArticleModal
            {...props}
            close={close}
            article={current === "add" ? undefined : current}
          />
        )
      )}
    </>
  );
}

function ArticleModal(props: Actions & { article?: Article; close: Close }) {
  const { article, state, close } = props;
  const { busy, error, save } = useSave(props);
  const [edit, setEdit] = useState(!article);
  const [title, setTitle] = useState(article?.title ?? "");
  const [body, setBody] = useState(article?.body ?? "");
  const remove =
    article &&
    (() =>
      save({ type: "removeArticle", id: article.id }, "Belge silindi.", close));
  return (
    <Modal
      title={edit ? (article ? "Belgeyi düzenle" : "Yeni belge") : title}
      close={close}
      busy={busy}
    >
      {edit ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim() && body.trim())
              save(
                {
                  type: "article",
                  id: article?.id,
                  title: title.trim(),
                  body: body.trim(),
                },
                "Belge kaydedildi.",
                close,
              );
          }}
        >
          <div className="ft-pad ft-stack">
            <label className="ft-field">
              Belge başlığı
              <input
                className="ft-input"
                required
                maxLength={250}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Örneğin, Teslimat koşulları"
              />
            </label>
            <label className="ft-field">
              İçerik
              <textarea
                className="ft-input"
                required
                maxLength={100000}
                rows={10}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Asistanın kullanabileceği bilgileri yazın."
              />
            </label>
            {error && <Notice warning>{error}</Notice>}
          </div>
          <Controls
            busy={busy}
            invalid={!body.trim() || !title.trim()}
            close={close}
            remove={remove}
          />
        </form>
      ) : (
        <>
          <div className="ft-pad ft-stack">
            <p className="ft-meta">
              Son güncelleme ·{" "}
              {new Date(article!.updatedAt).toLocaleString("tr")}
            </p>
            <p className="ft-prose">{body}</p>
          </div>
          {state.me.role === "admin" && (
            <div className="ft-bottom">
              <button className="ft-btn" onClick={() => setEdit(true)}>
                <Pencil size={15} />
                Belgeyi düzenle
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

function UploadModal(props: Actions & { close: Close }) {
  const { state, upload, close } = props;
  const { busy, error, setError, save } = useSave(props);
  const offline = state.mode === "offline";
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [over, setOver] = useState(false);
  function choose(next?: File) {
    if (!next) return;
    setFile(undefined);
    if (!next.size || next.size > 5 * 1024 * 1024)
      setError("Dosya boş veya 5 MB sınırını aşıyor.");
    else if (!(offline ? /\.(txt|md)$/i : /\.(txt|md|pdf)$/i).test(next.name))
      setError("Desteklenen bir dosya türü seçin.");
    else {
      setError("");
      setFile(next);
    }
  }
  return (
    <Modal title="Dosya yükle" close={close} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (file)
            save(
              async () => {
                if (!/\.pdf$/i.test(file.name)) {
                  const content = await file.text();
                  if (
                    !content.trim() ||
                    content.includes("\0") ||
                    content.includes("\uFFFD")
                  ) {
                    throw new InputError(
                      "Belgede okunabilir metin yok. UTF-8 kodlamasıyla kaydedilmiş bir dosya seçin.",
                    );
                  }
                  if (content.length > 100000)
                    throw new InputError(
                      "Belge en fazla 100.000 karakter olabilir.",
                    );
                }
                return upload(file);
              },
              "Dosya bilgi bankasına eklendi.",
              close,
            );
        }}
      >
        <div className="ft-stack ft-pad">
          <input
            type="file"
            ref={input}
            hidden
            accept={offline ? ".txt,.md" : ".pdf,.txt,.md"}
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className={"ft-drop" + (over ? " is-over" : "")}
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              choose(e.dataTransfer.files[0]);
            }}
          >
            <span className="ft-mark">
              <FileUp size={21} />
            </span>
            <strong>{file?.name ?? "Dosyanızı bırakın veya seçin"}</strong>
            <span className="ft-meta">
              {offline ? "TXT, MD" : "PDF, TXT, MD"} · En fazla 5 MB
            </span>
          </button>
          {error ? (
            <Notice warning>{error}</Notice>
          ) : (
            <Notice>
              {offline
                ? "Çevrimdışı demoda metin dosyaları desteklenir. PDF için sunuculu sürümü açın."
                : "Metin içeren PDF dosyaları en fazla 60 sayfa olabilir. Belge başına sınır 100.000 karakterdir."}
            </Notice>
          )}
        </div>
        <Controls
          busy={busy}
          invalid={!file}
          close={close}
          label="Bilgi bankasına ekle"
        />
      </form>
    </Modal>
  );
}

const tones = {
  friendly: "Samimi",
  formal: "Kurumsal",
  concise: "Kısa ve net",
};
const deptLabel = (name: string) =>
  name === "Tümü" ? "Tüm departmanlar" : name;

function Agents(props: Actions) {
  const { state } = props;
  const admin = state.me.role === "admin";
  const [current, setCurrent] = useState<Agent | "add" | null>(null);
  const { busy, save } = useSave(props);
  const openai = state.mode === "openai";
  const conflict = (agent: Agent) =>
    state.agents.some(
      (a) =>
        a.id !== agent.id && a.enabled && a.department === agent.department,
    );
  return (
    <>
      <Heading
        title="Asistan profilleri"
        detail="Ekibiniz için yanıt üslubunu ve çalışma kurallarını belirleyin."
      >
        {admin && (
          <button
            className="ft-btn is-primary"
            onClick={() => setCurrent("add")}
          >
            <Plus size={17} />
            Yeni asistan
          </button>
        )}
      </Heading>
      <div className="ft-stack">
        <section className="ft-card ft-hero">
          <div className="ft-line">
            <span className="ft-mark">
              <Sparkles size={23} />
            </span>
            <div className="ft-grow">
              <h2 className="ft-heading">
                {openai
                  ? "OpenAI bağlantısı yapılandırıldı"
                  : "Yerel yanıt motoru"}
              </h2>
              <p className="ft-sub">
                {openai
                  ? "Model, ilgili belgeleri ve asistan talimatlarını kullanarak taslak üretir."
                  : "Belgelerden eşleşen bilgilerle yanıt taslakları hazırlanır. Özel talimatlar için OpenAI bağlantısı gerekir."}
              </p>
            </div>
          </div>
          <div className="ft-facts">
            <div>
              <span className="ft-meta">Etkin asistan</span>
              <strong>{state.agents.filter((a) => a.enabled).length}</strong>
            </div>
            <div>
              <span className="ft-meta">Belge</span>
              <strong>{state.articles.length}</strong>
            </div>
          </div>
        </section>
        <div className="ft-agents">
          {state.agents.map((a) => (
            <article key={a.id} className="ft-card ft-pad ft-agent">
              <div className="ft-bar">
                <div className="ft-line ft-grow">
                  <span className="ft-mark">
                    <Bot size={22} />
                  </span>
                  <div className="ft-grow">
                    <h2 className="ft-heading ft-clip" title={a.name}>
                      {a.name}
                    </h2>
                    <span className="ft-meta ft-clip">
                      {deptLabel(a.department)}
                    </span>
                  </div>
                </div>
                {admin && (
                  <Toggle
                    checked={a.enabled}
                    label={a.name + " etkin"}
                    disabled={busy}
                    change={(enabled) => {
                      if (enabled && conflict(a))
                        return props.notify(
                          "Bu departmanda zaten bir asistan etkin.",
                        );
                      save(
                        { type: "agent", ...a, enabled },
                        enabled
                          ? "Asistan etkinleştirildi."
                          : "Asistan duraklatıldı.",
                      );
                    }}
                  />
                )}
              </div>
              <div className="ft-actions">
                <span className={"ft-badge" + (a.enabled ? " is-green" : "")}>
                  {a.enabled ? "Etkin" : "Duraklatıldı"}
                </span>
                <span className="ft-badge">
                  <MessageCircle size={13} />
                  {tones[a.tone]}
                </span>
              </div>
              <p className="ft-sub">
                {a.instructions || "Ek talimat girilmedi."}
              </p>
              {admin && (
                <button className="ft-btn" onClick={() => setCurrent(a)}>
                  <Pencil size={15} />
                  Asistanı düzenle
                </button>
              )}
            </article>
          ))}
          {admin && (
            <button className="ft-add-card" onClick={() => setCurrent("add")}>
              <span className="ft-mark">
                <Plus size={19} />
              </span>
              <strong>Departmana özel asistan</strong>
              <span className="ft-sub">
                Her ekibe farklı bir üslup ve talimat verin.
              </span>
            </button>
          )}
        </div>
        {!state.agents.length && !admin && (
          <Empty icon={<Bot />} title="Asistan eklenmedi">
            Bir yönetici yeni asistan oluşturabilir.
          </Empty>
        )}
        <Notice>
          Önce talebin departmanına ait etkin asistan seçilir. Eşleşme yoksa tüm
          departmanlara bakan asistan devreye girer. Taslakları ekip onaylar.
        </Notice>
      </div>
      {current && (
        <AgentModal
          {...props}
          agent={current === "add" ? undefined : current}
          close={() => setCurrent(null)}
        />
      )}
    </>
  );
}

function AgentModal(props: Actions & { agent?: Agent; close: Close }) {
  const { agent, close, state } = props;
  const { busy, error, save } = useSave(props);
  const options = ["Tümü", ...state.departments];
  const available = options.find(
    (dept) => !state.agents.some((a) => a.enabled && a.department === dept),
  );
  const [name, setName] = useState(agent?.name ?? "");
  const [department, setDept] = useState(
    agent?.department ?? available ?? "Tümü",
  );
  const [tone, setTone] = useState<Agent["tone"]>(agent?.tone ?? "friendly");
  const [instructions, setInstructions] = useState(agent?.instructions ?? "");
  const [enabled, setEnabled] = useState(agent?.enabled ?? !!available);
  const duplicate = state.agents.find(
    (a) => a.enabled && a.department === department && a.id !== agent?.id,
  );
  const invalid = !name.trim() || (enabled && !!duplicate);
  return (
    <Modal
      title={agent ? "Asistanı düzenle" : "Yeni asistan"}
      close={close}
      busy={busy}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid)
            save(
              {
                type: "agent",
                id: agent?.id,
                name: name.trim(),
                department,
                tone,
                instructions: instructions.trim(),
                enabled,
              },
              "Asistan kaydedildi.",
              close,
            );
        }}
      >
        <div className="ft-pad ft-stack">
          <label className="ft-field">
            Asistan adı
            <input
              className="ft-input"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örneğin, Satış Asistanı"
            />
          </label>
          <div className="ft-split">
            <label className="ft-field">
              Departman
              <select
                className="ft-input"
                value={department}
                onChange={(e) => setDept(e.target.value)}
              >
                {options.map((d) => (
                  <option key={d} value={d}>
                    {deptLabel(d)}
                  </option>
                ))}
              </select>
            </label>
            <label className="ft-field">
              Yanıt üslubu
              <select
                className="ft-input"
                value={tone}
                onChange={(e) => setTone(e.target.value as Agent["tone"])}
              >
                {Object.entries(tones).map(([key, label]) => (
                  <option value={key} key={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="ft-field">
            Özel talimatlar
            <textarea
              className="ft-input"
              maxLength={4000}
              rows={5}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Müşteriyle nasıl iletişim kurulmalı? Hangi işlemler için destek istenmeli?"
            />
            <span className="ft-meta">
              {state.mode !== "openai"
                ? "Talimatlar yalnızca OpenAI bağlantısıyla uygulanır."
                : "Hassas bilgi veya parola girmeyin."}
            </span>
          </label>
          <div className="ft-bar">
            <span>Asistan etkin</span>
            <Toggle
              label="Asistan etkin"
              checked={enabled}
              change={setEnabled}
            />
          </div>
          {duplicate && enabled ? (
            <Notice warning>
              {duplicate.name} bu departmanda etkin. Başka bir departman seçin
              veya bu asistanı duraklatın.
            </Notice>
          ) : (
            error && <Notice warning>{error}</Notice>
          )}
        </div>
        <Controls
          busy={busy}
          invalid={invalid}
          close={close}
          remove={
            agent &&
            (() =>
              save(
                { type: "removeAgent", id: agent.id },
                "Asistan silindi.",
                close,
              ))
          }
        />
      </form>
    </Modal>
  );
}

const triggers = {
  new: { label: "Yeni talep geldiğinde", icon: Inbox },
  negative: { label: "Müşteri mesajı olumsuzsa", icon: MessageCircle },
  urgent: { label: "Talep acilse", icon: Flag },
  idle: { label: "24 saat yanıt verilmezse", icon: Clock3 },
};
const effects = {
  assign: { label: "Departmana yönlendir", icon: Users },
  priority: { label: "Önceliği değiştir", icon: Flag },
  task: { label: "Görev oluştur", icon: ListChecks },
};
const levels = { high: "Yüksek", urgent: "Acil" };
function Rules(props: Actions) {
  const { state } = props;
  const [selected, setSelected] = useState<string | "add">(
    state.rules[0]?.id ?? "",
  );
  const rule = state.rules.find((r) => r.id === selected);
  const admin = state.me.role === "admin";
  const creating = selected === "add";
  const chooseFirst = () =>
    setSelected(state.rules.find((r) => r.id !== selected)?.id ?? "");
  return (
    <>
      <Heading
        title="İş akışları"
        detail="Gelen talepleri koşullara göre yönlendirin ve takip görevleri oluşturun."
      >
        {admin && (
          <button
            className="ft-btn is-primary"
            disabled={creating}
            onClick={() => setSelected("add")}
          >
            <Plus size={17} />
            Yeni kural
          </button>
        )}
      </Heading>
      <section className="ft-card ft-builder">
        <div className="ft-rule-list">
          <div className="ft-bar">
            <h2 className="ft-heading">Kurallar</h2>
            <span className="ft-badge">
              {state.rules.filter((r) => r.enabled).length} etkin
            </span>
          </div>
          <div className="ft-rule-strip">
            {creating && (
              <div className="ft-rule" aria-current="true">
                <span className="ft-status" />
                <span>Yeni kural</span>
                <ChevronRight size={15} />
              </div>
            )}
            {state.rules.map((r) => (
              <button
                key={r.id}
                type="button"
                className="ft-rule"
                aria-current={r.id === selected}
                onClick={() => setSelected(r.id)}
              >
                <span className={"ft-status" + (r.enabled ? " is-on" : "")} />
                <span>
                  {r.name}
                  <small>{effects[r.action].label}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        </div>
        {creating || rule ? (
          <RuleCanvas
            key={rule ? JSON.stringify(rule) : selected}
            {...props}
            rule={rule}
            close={chooseFirst}
            select={setSelected}
          />
        ) : (
          <Empty
            icon={<Workflow />}
            title={
              state.rules.length ? "Kural seçin" : "İlk kuralınızı oluşturun"
            }
          >
            {state.rules.length
              ? "Akışı görüntülemek için listeden bir kural seçin."
              : "Örneğin, olumsuz mesajlarda önceliği yükseltebilirsiniz."}
          </Empty>
        )}
      </section>
      <p className="ft-meta ft-builder-note">
        Kurallar kaydedildikten sonraki olaylara uygulanır. Duygu analizi için
        etkin bir asistan gerekir.
        {state.mode === "offline" &&
          " Çevrimdışı demoda geciken talepler sayfa açıldığında veya bir değişiklik kaydedildiğinde kontrol edilir."}
      </p>
    </>
  );
}

function RuleCanvas(
  props: Actions & { rule?: Rule; close: Close; select: (id: string) => void },
) {
  const { rule, state, close, select } = props;
  const { busy, error, save } = useSave(props);
  const admin = state.me.role === "admin";
  const [name, setName] = useState(rule?.name ?? "");
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [trigger, setTrigger] = useState<Rule["trigger"]>(
    rule?.trigger ?? "new",
  );
  const [action, setAction] = useState<Rule["action"]>(
    rule?.action ?? "assign",
  );
  const [value, setValue] = useState(rule?.value ?? state.departments[0] ?? "");
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const firstRuleIds = useRef(new Set(state.rules.map((r) => r.id)));
  useEffect(() => {
    if (saved && !rule) {
      const added = state.rules.find(
        (r) => !firstRuleIds.current.has(r.id) && r.name === name.trim(),
      );
      if (added) select(added.id);
    }
  }, [saved, rule, state.rules, name, select]);
  const TriggerIcon = triggers[trigger].icon;
  const EffectIcon = effects[action].icon;
  const changeAction = (key: Rule["action"]) => {
    setAction(key);
    setValue(
      key === "assign"
        ? (state.departments[0] ?? "")
        : key === "priority"
          ? "high"
          : "",
    );
  };
  const changed =
    !rule ||
    rule.name !== name.trim() ||
    rule.enabled !== enabled ||
    rule.trigger !== trigger ||
    rule.action !== action ||
    rule.value !== value.trim();
  const invalid = !changed || !name.trim() || !value.trim();
  function reset() {
    if (!rule) return;
    setName(rule.name);
    setEnabled(rule.enabled);
    setTrigger(rule.trigger);
    setAction(rule.action);
    setValue(rule.value);
  }
  return (
    <form
      className="ft-canvas"
      onSubmit={(e) => {
        e.preventDefault();
        if (admin && !invalid && !confirm)
          save(
            {
              type: "rule",
              id: rule?.id,
              name: name.trim(),
              trigger,
              action,
              value: value.trim(),
              enabled,
            },
            "Kural kaydedildi.",
            () => setSaved(true),
          );
      }}
    >
      <div className="ft-bar ft-canvas-head">
        <input
          className="ft-input ft-grow"
          aria-label="Kural adı"
          value={name}
          maxLength={120}
          required
          readOnly={!admin}
          onChange={(e) => setName(e.target.value)}
          placeholder="Kural adı yazın"
        />
        <div className="ft-actions">
          <span className="ft-meta">{enabled ? "Etkin" : "Duraklatıldı"}</span>
          {admin && (
            <Toggle checked={enabled} label="Kural etkin" change={setEnabled} />
          )}
        </div>
      </div>
      <div className="ft-flow">
        <label className="ft-node ft-card">
          <span className="ft-line">
            <span className="ft-mark">
              <TriggerIcon size={18} />
            </span>
            Tetikleyici
          </span>
          <select
            className="ft-input"
            value={trigger}
            aria-label="Tetikleyici"
            disabled={!admin}
            onChange={(e) => setTrigger(e.target.value as Rule["trigger"])}
          >
            {Object.entries(triggers).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <span className="ft-connector" aria-hidden="true">
          <ArrowDown size={15} />
        </span>
        <div className="ft-node ft-card">
          <label className="ft-field">
            <span className="ft-line">
              <span className="ft-mark is-green">
                <EffectIcon size={18} />
              </span>
              İşlem
            </span>
            <select
              className="ft-input"
              value={action}
              aria-label="İşlem"
              disabled={!admin}
              onChange={(e) => changeAction(e.target.value as Rule["action"])}
            >
              {Object.entries(effects).map(([key, item]) => (
                <option key={key} value={key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {action === "task" ? (
            <input
              className="ft-input"
              aria-label="Görev başlığı"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
              maxLength={250}
              placeholder="Görev başlığı"
              readOnly={!admin}
            />
          ) : (
            <select
              className="ft-input"
              aria-label={action === "assign" ? "Departman" : "Öncelik"}
              value={value}
              disabled={!admin}
              onChange={(e) => setValue(e.target.value)}
            >
              {action === "assign"
                ? state.departments.map((d) => <option key={d}>{d}</option>)
                : Object.entries(levels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
            </select>
          )}
        </div>
      </div>
      {error && <Notice warning>{error}</Notice>}
      {admin && (
        <div className="ft-bottom">
          {rule ? (
            <button
              className="ft-btn is-danger"
              type="button"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              <Trash2 size={15} />
              Sil
            </button>
          ) : (
            <button
              className="ft-btn"
              type="button"
              disabled={busy}
              onClick={close}
            >
              Vazgeç
            </button>
          )}
          <div className="ft-actions">
            {changed && rule && (
              <button
                type="button"
                className="ft-btn"
                onClick={reset}
                disabled={busy}
              >
                Geri al
              </button>
            )}
            <button
              type="submit"
              className="ft-btn is-primary"
              disabled={busy || invalid}
            >
              <Check size={16} />
              {busy ? "Kaydediliyor…" : "Kuralı kaydet"}
            </button>
          </div>
        </div>
      )}
      {confirm && rule && (
        <Modal
          title="Kural silinsin mi?"
          close={() => setConfirm(false)}
          busy={busy}
        >
          <p className="ft-pad">
            {rule.name} kuralı silinecek. Önceden oluşturulan görevler korunur.
          </p>
          <div className="ft-bottom">
            <button
              type="button"
              className="ft-btn"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Vazgeç
            </button>
            <button
              type="button"
              className="ft-btn is-danger"
              disabled={busy}
              onClick={() =>
                save(
                  { type: "removeRule", id: rule.id },
                  "Kural silindi.",
                  close,
                )
              }
            >
              Kalıcı olarak sil
            </button>
          </div>
        </Modal>
      )}
    </form>
  );
}

const sections = {
  team: { label: "Ekip", icon: Users },
  departments: { label: "Departmanlar", icon: Layers3 },
  integrations: { label: "Entegrasyonlar", icon: Network },
};

function Settings(props: Actions) {
  const { state } = props;
  const [section, setSection] = useState<keyof typeof sections>("team");
  const [current, setCurrent] = useState<Member | "add" | null>(null);
  const admin = state.me.role === "admin";
  return (
    <>
      <Heading
        title="Çalışma alanı ayarları"
        detail={
          state.workspace.name + " · " + (admin ? "Yönetici" : "Temsilci")
        }
      >
        {admin && section === "team" && (
          <button
            className="ft-btn is-primary"
            onClick={() => setCurrent("add")}
          >
            <UserPlus size={16} />
            Üye ekle
          </button>
        )}
      </Heading>
      <div className="ft-stack">
        <div className="ft-tabs" role="group" aria-label="Ayar kategorileri">
          {(Object.keys(sections) as (keyof typeof sections)[]).map((key) => {
            const { icon: Icon, label } = sections[key];
            return (
              <button
                className="ft-tab"
                key={key}
                aria-pressed={key === section}
                onClick={() => setSection(key)}
              >
                <Icon size={16} />
                {label}
              </button>
            );
          })}
        </div>
        {section === "team" ? (
          <>
            <section className="ft-card">
              <div className="ft-person ft-columns">
                <span>Ekip üyesi · {state.members.length}</span>
                <span>Departman</span>
                <span>Rol</span>
              </div>
              {state.members.map((m, i) => {
                const self = m.id === state.me.id;
                const editable = admin && (m.id !== "m1" || self);
                const abbr = m.name
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join("")
                  .toLocaleUpperCase("tr");
                return (
                  <div key={m.id} className="ft-person">
                    <div className="ft-line">
                      <span
                        className={
                          "ft-mark " +
                          ["", "is-blue", "is-orange", "is-green"][i % 4]
                        }
                      >
                        {abbr}
                      </span>
                      <div className="ft-grow">
                        <span className="ft-name ft-clip">
                          {m.name}{" "}
                          {self && <span className="ft-meta">(siz)</span>}
                        </span>
                        <span className="ft-meta ft-clip" title={m.email}>
                          {m.email}
                        </span>
                      </div>
                    </div>
                    <span className="ft-clip" title={m.department}>
                      {m.department}
                    </span>
                    <span
                      className={
                        "ft-badge" + (m.role === "admin" ? " is-purple" : "")
                      }
                    >
                      {m.role === "admin" ? (
                        <>
                          <ShieldCheck size={13} />
                          Yönetici
                        </>
                      ) : (
                        "Temsilci"
                      )}
                    </span>
                    {editable && (
                      <button
                        className="ft-icon"
                        aria-label={m.name + " üyesini düzenle"}
                        onClick={() => setCurrent(m)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                  </div>
                );
              })}
            </section>
            <Notice>
              Temsilciler bu çalışma alanındaki tüm talepleri yanıtlayabilir.
              Yöneticiler ayrıca ekip üyelerini, belgeleri, asistanları ve
              otomasyonları düzenleyebilir.
            </Notice>
          </>
        ) : section === "departments" ? (
          <Departments {...props} />
        ) : (
          <Integrations {...props} />
        )}
      </div>
      {current && (
        <MemberModal
          {...props}
          member={current === "add" ? undefined : current}
          close={() => setCurrent(null)}
        />
      )}
    </>
  );
}

function MemberModal(props: Actions & { member?: Member; close: Close }) {
  const { state, member, close } = props;
  const { busy, error, save } = useSave(props);
  const self = member?.id === state.me.id;
  const offline = state.mode === "offline";
  const [name, setName] = useState(member?.name ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [department, setDepartment] = useState(
    member?.department ?? state.departments[0],
  );
  const [role, setRole] = useState<Member["role"]>(member?.role ?? "agent");
  const address = email.trim().toLowerCase();
  const duplicate = state.members.some(
    (m) => m.email.toLowerCase() === address && m.id !== member?.id,
  );
  const invalid = !name.trim() || !address || duplicate;
  return (
    <Modal
      title={member ? "Üyeyi düzenle" : "Yeni ekip üyesi"}
      close={close}
      busy={busy}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid)
            save(
              {
                type: "member",
                id: member?.id,
                name: name.trim(),
                role,
                email: address,
                department,
                ...(!offline && password ? { password } : {}),
              },
              member ? "Üye güncellendi." : "Üye eklendi.",
              close,
            );
        }}
      >
        <div className="ft-pad ft-stack">
          <label className="ft-field">
            Ad soyad
            <input
              className="ft-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={120}
              placeholder="Ad ve soyad"
              autoComplete="off"
            />
          </label>
          <label className="ft-field">
            E-posta
            <input
              className="ft-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              required
              pattern=".+@.+[.].+"
              maxLength={254}
              disabled={self}
              autoComplete="off"
              placeholder="isim@firma.com"
            />
          </label>
          <div className="ft-split">
            <label className="ft-field">
              Departman
              <select
                className="ft-input"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              >
                {state.departments.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="ft-field">
              Rol
              <select
                className="ft-input"
                aria-label="Rol"
                value={role}
                onChange={(e) => setRole(e.target.value as Member["role"])}
                disabled={self}
              >
                <option value="agent">Temsilci</option>
                <option value="admin">Yönetici</option>
              </select>
            </label>
          </div>
          {offline ? (
            <Notice>
              Çevrimdışı demoda üyeleri taleplere atayabilirsiniz. Ayrı oturum
              açmak için sunuculu sürümü kullanın.
            </Notice>
          ) : (
            <div className="ft-field">
              <label htmlFor="ft-password">
                {member ? "Yeni parola (isteğe bağlı)" : "Parola"}
              </label>
              <div className="ft-password">
                <input
                  className="ft-input"
                  id="ft-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type={show ? "text" : "password"}
                  minLength={8}
                  maxLength={200}
                  autoComplete="new-password"
                  required={!member}
                  placeholder="En az 8 karakter"
                />
                <button
                  type="button"
                  className="ft-icon"
                  aria-label={show ? "Parolayı gizle" : "Parolayı göster"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <span className="ft-meta">
                {member
                  ? "Değiştirmek istemiyorsanız boş bırakın."
                  : "Hesap hemen oluşturulur. Otomatik davet e-postası gönderilmez."}
              </span>
            </div>
          )}
          {duplicate ? (
            <Notice warning>Bu e-posta adresi zaten kayıtlı.</Notice>
          ) : (
            error && <Notice warning>{error}</Notice>
          )}
        </div>
        <Controls
          busy={busy}
          invalid={invalid}
          close={close}
          label={member ? "Kaydet" : "Üye ekle"}
          remove={
            member && !self && member.id !== "m1"
              ? () =>
                  save(
                    { type: "removeMember", id: member.id },
                    "Üye silindi.",
                    close,
                  )
              : undefined
          }
        />
      </form>
    </Modal>
  );
}

function Departments(props: Actions) {
  const { state } = props;
  const { busy, error, save } = useSave(props);
  const [name, setName] = useState("");
  const invalid =
    !name.trim() ||
    [...state.departments, "Tümü"].some(
      (d) =>
        d.localeCompare(name.trim(), "tr", { sensitivity: "accent" }) === 0,
    );
  return (
    <section className="ft-card">
      {state.me.role === "admin" && (
        <form
          className="ft-line ft-dept"
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalid)
              save(
                { type: "department", name: name.trim() },
                "Departman eklendi.",
                () => setName(""),
              );
          }}
        >
          <input
            className="ft-input ft-grow"
            aria-label="Yeni departman adı"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Yeni departman adı"
            required
            maxLength={60}
          />
          <button
            type="submit"
            className="ft-btn is-primary"
            disabled={invalid || busy}
          >
            <Plus size={16} />
            Ekle
          </button>
        </form>
      )}
      {name.trim() && invalid ? (
        <Notice warning>Farklı bir departman adı seçin.</Notice>
      ) : (
        error && <Notice warning>{error}</Notice>
      )}
      {state.departments.map((name) => (
        <div className="ft-bar ft-dept" key={name}>
          <div className="ft-line ft-grow">
            <span className="ft-mark is-blue">
              <Layers3 size={18} />
            </span>
            <span className="ft-name ft-clip" title={name}>
              {name}
            </span>
          </div>
          <span className="ft-meta">
            {state.members.filter((m) => m.department === name).length} üye
          </span>
          <span className="ft-badge">
            {
              state.tickets.filter(
                (t) => t.department === name && t.status !== "resolved",
              ).length
            }{" "}
            açık talep
          </span>
        </div>
      ))}
    </section>
  );
}

function Integrations({ state, notify }: Actions) {
  const [copied, setCopied] = useState(false);
  const offline = state.mode === "offline";
  const path = "/api/webhooks/" + encodeURIComponent(state.workspace.id);
  const example = JSON.stringify(
    {
      eventId: "web-104",
      name: "Ada Yılmaz",
      email: "ada@example.test",
      channel: "Web",
      subject: "İade talebi",
      body: "Bir ürünü kaç gün içinde iade edebilirim?",
    },
    null,
    2,
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(example);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify("Kopyalama izni verilmedi. Metni seçip kopyalayın.");
    }
  }
  return (
    <div className="ft-stack">
      {offline && (
        <Notice>
          Bu örnekler sunuculu sürüm içindir. Çevrimdışı demo dış sistemlere
          bağlanmaz.
        </Notice>
      )}
      <article className="ft-card ft-pad ft-stack">
        <div className="ft-line">
          <span className="ft-mark">
            <Webhook size={20} />
          </span>
          <div>
            <h2 className="ft-heading">Gelen mesajlar</h2>
            <p className="ft-sub">
              Harici bir form veya n8n akışı üzerinden yeni talep açın.
            </p>
          </div>
        </div>
        <div className="ft-code">
          <div className="ft-bar">
            <code>
              <strong>POST</strong> {path}
            </code>
            <button
              type="button"
              className="ft-icon"
              aria-label="Örnek JSON metnini kopyala"
              onClick={copy}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <pre>{example}</pre>
        </div>
        <p className="ft-sub">
          Sunucuda <code>WEBHOOK_SECRET</code> ile{" "}
          <code>WEBHOOK_WORKSPACE</code> değerlerini yapılandırın. İstekte{" "}
          <code>Authorization: Bearer &lt;anahtar&gt;</code> başlığını ve her
          mesaj için benzersiz bir <code>eventId</code> gönderin. Anahtarı
          tarayıcı koduna koymayın.
        </p>
      </article>
      <div className="ft-split">
        <article className="ft-card ft-pad">
          <div className="ft-line">
            <span className="ft-mark is-green">
              <Bot size={20} />
            </span>
            <h2 className="ft-heading">OpenAI</h2>
          </div>
          <p className="ft-sub">
            {state.mode === "openai"
              ? "OpenAI yapılandırıldı. API erişiminde sorun olursa yerel yanıt motoru kullanılabilir."
              : "Model destekli yanıtlar için sunucuda OPENAI_API_KEY tanımlayın. Demo ortamında ENABLE_DEMO_OPENAI ayarını da açın. API anahtarları bu ekranda saklanmaz."}
          </p>
        </article>
        <article className="ft-card ft-pad">
          <div className="ft-line">
            <span className="ft-mark is-blue">
              <Code2 size={20} />
            </span>
            <h2 className="ft-heading">MCP ve API</h2>
          </div>
          <p className="ft-sub">
            MCP araçlarıyla talep durumlarını sorgulayabilir, bilgi bankasında
            arama yapabilirsiniz. Sunuculu kurulumda istek örneklerini{" "}
            {offline ? (
              <code>/docs</code>
            ) : (
              <a href="/docs" target="_blank" rel="noreferrer">
                /docs
              </a>
            )}{" "}
            adresinde inceleyin.
          </p>
        </article>
      </div>
    </div>
  );
}
