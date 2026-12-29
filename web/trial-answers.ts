import type { State, Ticket } from "./types";
import { publicText } from "../hosting/guard.mjs";
import seed from "../backend/seed.json";
export type Answer = NonNullable<Ticket["ai"]>;
export const unchangedPolicies = (s: State) =>
  s.workspace.id === seed.workspace.id &&
  s.articles.length === seed.articles.length &&
  seed.articles.every((p) =>
    s.articles.some(
      (a) => a.id === p.id && a.title === p.title && a.body === p.body,
    ),
  );
export const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Questions only. Never upload state, drafts, notes, previous answers, sample
// orders, edited knowledge or display names. Stop context at privacy boundaries.
export function cloudInput(
  question: string,
  history: string[],
  answer: Answer,
) {
  const q = fold(question);
  if (
    !publicText(question) ||
    answer.model !== "local" ||
    (answer.sources.length > 1 &&
      answer.confidence === "high" &&
      !answer.handoff) ||
    ["Sohbet", "Selamlama", "Teşekkür", "Canlı destek"].includes(
      answer.intent,
    ) ||
    /sepet|\d+ (?:gun|hafta|ay|tl|lira|yil)|insan misin|bot musun|sistem|yapay zeka|ozetle|benim adim|\bben [a-z]+$/.test(
      q,
    ) ||
    /hassas bilgi|kapsamı dışında|erişim isteniyor/.test(answer.summary || "")
  )
    return;
  const detailed =
    q.split(" ").length > 12 ||
    /(?: ama | fakat | hem | yine | o zaman | yaptim| zaten | yine de| nasil yani| hicbir| sinir|biktim|anlamad|kizgin|magdur|olmad[iu]|anlamiyorsun|ne demek|cozem|denedim|gelmed[iu])/.test(
      " " + q,
    );
  if (!(
    detailed ||
    answer.confidence === "low" ||
    answer.intent === "Genel destek" ||
    (answer.handoff && q.split(" ").length > 5)
  ))
    return;
  const messages = [question];
  for (const prior of history.slice(-3).reverse()) {
    if (!publicText(prior) || messages.join("").length + prior.length > 1250)
      break;
    messages.unshift(prior);
  }
  return messages;
}
export async function enhance(
  questions: string[],
  answer: Answer,
  signal: AbortSignal,
): Promise<Answer> {
  const result = await fetch("/api/support", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    signal,
    body: JSON.stringify({ questions }),
  });
  if (!result.ok) return answer;
  const payload = await result.json();
  if (
    typeof payload?.draft !== "string" ||
    typeof payload.model !== "string" ||
    !payload.model.startsWith("gpt-") ||
    !payload.draft.trim() ||
    !Array.isArray(payload.sources) ||
    !payload.sources.every((id: string) =>
      seed.articles.some((a) => a.id === id),
    )
  )
    return answer;
  return {
    ...answer,
    draft: payload.draft,
    handoff: !!payload.handoff,
    model: payload.model,
    sources: payload.sources,
    evidence: [],
    confidence: undefined,
  };
}
