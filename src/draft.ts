import {
  hasFaqKeywordOverlap,
  MATCH_THRESHOLD,
  normalizeTokens,
  searchFaq
} from "./faq.js";
import { MCP_STATUS } from "./status.js";

export const HUMAN_APPROVAL_NOTE =
  "Nothing is sent. A human must review and approve this draft before any use.";

export interface DraftReplyInput {
  complaint: string;
  customer_name?: string;
}

const ESCALATION_WORDS = [
  "sue", "lawyer", "legal", "court", "police", "injure", "hospital", "fraud",
  "scam", "threat", "harass", "discriminat", "attorney", "solicitor", "hurt",
  "burn", "hack", "chargeback", "unsafe", "dangerous", "poison", "allergic",
  "ambulance", "regulator", "ombudsman"
];
const ESCALATION_PHRASES = [
  "dispute a charge",
  "allergic reaction",
  "data breach",
  "data leak"
].map((phrase) => normalizeTokens(phrase));
const ESCALATION_TERMS = new Set(
  ESCALATION_WORDS.flatMap((term) => normalizeTokens(term))
);

function containsEscalationTerm(complaint: string): boolean {
  const tokens = normalizeTokens(complaint);
  if (tokens.some((token) => ESCALATION_TERMS.has(token))) return true;

  return ESCALATION_PHRASES.some((phrase) =>
    tokens.some((_, index) =>
      phrase.every((term, offset) => tokens[index + offset] === term)
    )
  );
}

export function draftReply(input: DraftReplyInput) {
  if (containsEscalationTerm(input.complaint)) {
    return {
      status: MCP_STATUS.NEEDS_HUMAN,
      reason: "sensitive topic" as const,
      reply: null,
      evidence_faq_ids: [] as string[],
      note: HUMAN_APPROVAL_NOTE
    };
  }

  const result = searchFaq(input.complaint, 3);
  const rankedEvidence = result.matches.filter(
    (match) =>
      match.score >= MATCH_THRESHOLD &&
      hasFaqKeywordOverlap(input.complaint, match.id)
  );

  const top = rankedEvidence[0];
  if (!top) {
    return {
      status: MCP_STATUS.NEEDS_HUMAN,
      reply: null,
      evidence_faq_ids: [] as string[],
      note: HUMAN_APPROVAL_NOTE
    };
  }

  const second = rankedEvidence[1];
  if (
    second &&
    second.category !== top.category &&
    second.score >= top.score * 0.85
  ) {
    return {
      status: MCP_STATUS.NEEDS_HUMAN,
      reason: "ambiguous topic" as const,
      reply: null,
      evidence_faq_ids: [] as string[],
      note: HUMAN_APPROVAL_NOTE
    };
  }

  const evidence = rankedEvidence.filter(
    (match, index) =>
      index === 0 ||
      (match.category === top.category && match.score >= top.score * 0.85)
  );
  const greeting = input.customer_name
    ? `Hello ${input.customer_name},`
    : "Hello,";
  const answerText = evidence.map((match) => match.answer).join("\n\n");

  return {
    status: MCP_STATUS.DRAFT_READY,
    reply: `${greeting}\n\n${answerText}\n\nKind regards,\nCustomer Support`,
    evidence_faq_ids: evidence.map((match) => match.id),
    note: HUMAN_APPROVAL_NOTE
  };
}
