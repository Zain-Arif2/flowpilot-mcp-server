import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
  category: string;
  keywords: string[];
}

export interface FaqMatch extends Pick<FaqEntry, "id" | "question" | "answer"> {
  score: number;
}

const faqPath = fileURLToPath(new URL("../data/faq.json", import.meta.url));
export const faqs = JSON.parse(readFileSync(faqPath, "utf8")) as FaqEntry[];
export const MATCH_THRESHOLD = 0.12;

const STOPWORDS = new Set([
  "a", "about", "after", "all", "am", "an", "and", "are", "as", "at", "be",
  "because", "been", "before", "but", "by", "can", "could", "did", "do", "does",
  "for", "from", "had", "has", "have", "he", "her", "here", "his", "how", "i",
  "if", "in", "into", "is", "it", "its", "me", "my", "of", "on", "or", "our",
  "she", "should", "so", "that", "the", "their", "them", "they", "this", "those",
  "these", "to", "us", "was", "we", "were", "what", "when", "where", "which",
  "who", "why", "will", "with", "would", "you", "your",
  "help", "item", "next", "order", "product", "shop", "steps", "team"
]);

function stem(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.length > 5 && token.endsWith("ing")) {
    const root = token.slice(0, -3);
    return root.length > 2 && root.at(-1) === root.at(-2)
      ? root.slice(0, -1)
      : root;
  }
  if (token.length > 4 && token.endsWith("ed")) {
    const root = token.slice(0, -2);
    return root.length > 2 && root.at(-1) === root.at(-2)
      ? root.slice(0, -1)
      : root;
  }
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) {
    return token.slice(0, -1);
  }
  return token;
}

const tokenize = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((token) => !STOPWORDS.has(token))
    .map(stem);

const documents = faqs.map((faq) => ({
  faq,
  terms: tokenize(`${faq.question} ${faq.answer} ${faq.keywords.join(" ")}`)
}));
const termsByFaqId = new Map(
  documents.map(({ faq, terms }) => [faq.id, new Set(terms)])
);

export function hasFaqKeywordOverlap(query: string, faqId: string): boolean {
  const documentTerms = termsByFaqId.get(faqId);
  return tokenize(query).some((term) => documentTerms?.has(term));
}

const documentFrequency = new Map<string, number>();
for (const document of documents) {
  for (const term of new Set(document.terms)) {
    documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
  }
}

const averageLength =
  documents.reduce((total, document) => total + document.terms.length, 0) /
  documents.length;

function scoreDocument(queryTerms: string[], terms: string[]): number {
  const termCounts = new Map<string, number>();
  for (const term of terms) {
    termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
  }

  const k1 = 1.2;
  const b = 0.75;
  let score = 0;
  for (const term of new Set(queryTerms)) {
    const frequency = termCounts.get(term) ?? 0;
    if (frequency === 0) continue;

    const documentCount = documents.length;
    const df = documentFrequency.get(term) ?? 0;
    const idf = Math.log(1 + (documentCount - df + 0.5) / (df + 0.5));
    const lengthFactor =
      frequency +
      k1 * (1 - b + b * (terms.length / averageLength));
    score += idf * ((frequency * (k1 + 1)) / lengthFactor);
  }

  return score;
}

export function searchFaq(query: string, limit = 3): {
  matches: FaqMatch[];
  no_match: boolean;
} {
  const queryTerms = tokenize(query);
  const matches = documents
    .map(({ faq, terms }) => {
      const rawScore = scoreDocument(queryTerms, terms);
      return {
        id: faq.id,
        question: faq.question,
        answer: faq.answer,
        score: Number((rawScore / (rawScore + 2.5)).toFixed(4))
      };
    })
    .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
    .slice(0, limit);

  return {
    matches,
    no_match: !matches.some(
      (match) =>
        match.score >= MATCH_THRESHOLD &&
        hasFaqKeywordOverlap(query, match.id)
    )
  };
}
