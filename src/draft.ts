import { hasFaqKeywordOverlap, MATCH_THRESHOLD, searchFaq } from "./faq.js";

export const HUMAN_APPROVAL_NOTE =
  "Nothing is sent. A human must review and approve this draft before any use.";

export interface DraftReplyInput {
  complaint: string;
  customer_name?: string;
}

const ESCALATION_TERMS = new Set([
  "sue", "lawyer", "legal", "court", "police", "injured", "injury", "hospital",
  "fraud", "scam", "threat", "harassment", "discrimination"
]);

export function draftReply(input: DraftReplyInput) {
  const complaintTerms = input.complaint.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const mentionsDataBreach = complaintTerms.some(
    (term, index) => term === "data" && complaintTerms[index + 1] === "breach"
  );
  if (
    mentionsDataBreach ||
    complaintTerms.some((term) => ESCALATION_TERMS.has(term))
  ) {
    return {
      status: "needs_human" as const,
      reason: "sensitive topic" as const,
      reply: null,
      evidence_faq_ids: [] as string[],
      note: HUMAN_APPROVAL_NOTE
    };
  }

  const result = searchFaq(input.complaint, 3);
  const evidence = result.matches.filter(
    (match) =>
      match.score >= MATCH_THRESHOLD &&
      hasFaqKeywordOverlap(input.complaint, match.id)
  );

  if (evidence.length === 0) {
    return {
      status: "needs_human" as const,
      reply: null,
      evidence_faq_ids: [] as string[],
      note: HUMAN_APPROVAL_NOTE
    };
  }

  const greeting = input.customer_name
    ? `Hello ${input.customer_name},`
    : "Hello,";
  const answerText = evidence.map((match) => match.answer).join("\n\n");

  return {
    status: "DRAFT_NEEDS_HUMAN_APPROVAL" as const,
    reply: `${greeting}\n\n${answerText}\n\nKind regards,\nCustomer Support`,
    evidence_faq_ids: evidence.map((match) => match.id),
    note: HUMAN_APPROVAL_NOTE
  };
}
