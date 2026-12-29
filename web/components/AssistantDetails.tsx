import { BookOpenText, ChevronDown } from "lucide-react";
import type { Article, Ticket } from "../types";

type Answer = NonNullable<Ticket["ai"]>;

const confidenceLabels = {
  high: "Yüksek güven",
  medium: "Orta güven",
  low: "Düşük güven",
};

export function Confidence({ level }: { level?: Answer["confidence"] }) {
  return level ? (
    <span className={"answer-confidence confidence-" + level}>
      {confidenceLabels[level]}
    </span>
  ) : null;
}

// Only display quotes if the corresponding passage is present in the source.
// Whitespace can differ after text extraction from PDFs or other rich content.
const canonical = (text: string) => text.replace(/\s+/g, " ").trim();

export function citedPassages(ai: Answer, articles: Article[]) {
  return [...new Set(ai.sources)].flatMap((id) => {
    const article = articles.find((a) => a.id === id);
    if (!article) return [];
    const normalizedBody = canonical(article.body);
    const quotes = (ai.evidence ?? [])
      .filter((item) => item.id === id)
      .map((item) => canonical(item.quote))
      .filter((quote) => quote && normalizedBody.includes(quote));
    return [{ article, quotes: [...new Set(quotes)] }];
  });
}

export function AssistantDetails({
  ai,
  articles,
  inspect,
}: {
  ai: Answer;
  articles: Article[];
  inspect: (article: Article) => void;
}) {
  const citations = citedPassages(ai, articles).filter(
    ({ quotes }) => quotes.length,
  );
  if (!ai.summary && !ai.nextStep && !ai.confidence && !citations.length)
    return null;
  return (
    <details className="answer-details">
      <summary>
        <BookOpenText size={15} />
        {ai.summary ? "Görüşme özeti" : "Yanıt analizi"}
        <Confidence level={ai.confidence} />
        <ChevronDown size={14} />
      </summary>
      <div className="answer-facts">
        {ai.summary && <p>{ai.summary}</p>}
        {ai.nextStep && (
          <div>
            <strong>Önerilen adım</strong>
            <p>{ai.nextStep}</p>
          </div>
        )}
        {citations.map(({ article, quotes }) => (
          <div key={article.id}>
            <button
              type="button"
              title="Belgenin tamamını aç"
              onClick={() => inspect(article)}
            >
              {article.title}
            </button>
            {quotes.map((quote) => (
              <blockquote key={quote}>“{quote}”</blockquote>
            ))}
          </div>
        ))}
        {ai.confidence && (
          <p className="answer-note">
            Güven düzeyi asistanın tahminidir. Yanıtı göndermeden önce bilgileri
            doğrulayın.
          </p>
        )}
      </div>
    </details>
  );
}
