export type Status = "open" | "pending" | "resolved";
export type Member = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "agent";
  department: string;
};
export type Rule = {
  id: string;
  name: string;
  enabled: boolean;
  trigger: "new" | "negative" | "urgent" | "idle";
  action: "assign" | "priority" | "task";
  value: string;
};
export type Agent = {
  id: string;
  name: string;
  department: string;
  tone: "friendly" | "formal" | "concise";
  instructions: string;
  enabled: boolean;
};
export type Article = {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
};
export type Message = {
  id: string;
  from: "customer" | "agent" | "note";
  body: string;
  at: string;
  author?: string;
  automated?: boolean;
};
export type Ticket = {
  id: string;
  name: string;
  email: string;
  subject: string;
  channel: "Web" | "E-posta" | "WhatsApp" | "Instagram";
  status: Status;
  priority: "normal" | "high" | "urgent";
  department: string;
  assignee: string;
  unread: boolean;
  messages: Message[];
  assistance?: "automatic" | "requested" | "human";
  order?: { id: string; product: string; status: string; amount: string };
  ai?: {
    sent?: boolean;
    intent: string;
    sentiment: "Olumlu" | "Nötr" | "Olumsuz";
    draft: string;
    sources: string[];
    handoff: boolean;
    model: string;
    summary?: string;
    nextStep?: string;
    evidence?: { id: string; quote: string }[];
    confidence?: "high" | "medium" | "low";
  };
  tasks: { id: string; title: string; done: boolean }[];
};
export type State = {
  customerChat?: boolean;
  workspace: { id: string; name: string };
  workspaces: { id: string; name: string }[];
  me: Member;
  members: Member[];
  departments: string[];
  articles: Article[];
  agents: Agent[];
  rules: Rule[];
  tickets: Ticket[];
  usage: { calls: number; tokens: number; cost: number };
  mode: "demo" | "openai" | "offline";
};
export type Command = { type: string; [key: string]: unknown };
export type Actions = {
  state: State;
  act: (c: Command) => Promise<boolean>;
  upload: (file: File) => Promise<boolean>;
  notify: (s: string) => void;
};
export type Tool = "knowledge" | "agents" | "rules" | "settings";
