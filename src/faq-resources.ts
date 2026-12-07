import { faqs, type FaqEntry } from "./faq.js";

export const FAQ_MIME_TYPE = "application/json";

export function listFaqResources() {
  return faqs.map((faq) => ({
    uri: `faq://${faq.id}`,
    name: faq.id,
    description: faq.question,
    mimeType: FAQ_MIME_TYPE
  }));
}

export function completeFaqId(value: string) {
  return faqs.map((faq) => faq.id).filter((id) => id.startsWith(value));
}

export function readAllFaqs(uri: URL) {
  return {
    contents: [{ uri: uri.href, mimeType: FAQ_MIME_TYPE, text: JSON.stringify(faqs) }]
  };
}

export function readFaqEntry(uri: URL, variables: { id: string }) {
  const faq: FaqEntry | undefined = faqs.find((entry) => entry.id === variables.id);
  if (!faq) {
    throw new Error(`Unknown FAQ id: ${variables.id}`);
  }
  return {
    contents: [{ uri: uri.href, mimeType: FAQ_MIME_TYPE, text: JSON.stringify(faq) }]
  };
}
