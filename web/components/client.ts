import type { Command, State } from "../types";

export type Sandbox = {
  subscribe: (f: (s: State) => void) => () => void;
  load: () => State;
  send: (command: Command) => State;
  reset: () => State;
};
export async function request(path: string, body?: unknown): Promise<State> {
  const file = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: body && !file ? { "Content-Type": "application/json" } : undefined,
    body: file ? body : body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).detail;
    throw Object.assign(
      new Error(
        typeof detail === "string"
          ? detail
          : "İşlem tamamlanamadı. Alanları kontrol edin.",
      ),
      { status: res.status },
    );
  }
  return res.json();
}
