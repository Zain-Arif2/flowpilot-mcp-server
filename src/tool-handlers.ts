import { draftReply } from "./draft.js";
import { searchFaq } from "./faq.js";
import { draftInputSchema, searchInputSchema } from "./schemas.js";

export type SearchFaqInput = ReturnType<typeof searchInputSchema.parse>;
export type DraftReplyToolInput = ReturnType<typeof draftInputSchema.parse>;

export function searchFaqTool(input: SearchFaqInput) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(searchFaq(input.query, input.limit)) }]
  };
}

export function draftReplyTool(input: DraftReplyToolInput) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(draftReply(input)) }]
  };
}
