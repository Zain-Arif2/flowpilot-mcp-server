import { describe, expect, it } from "vitest";
import { draftReply } from "../src/draft.js";
import { searchFaq } from "../src/faq.js";
import { draftInputSchema, searchInputSchema } from "../src/schemas.js";

describe("FAQ search", () => {
  it.each([
    ["My parcel has not arrived and the delivery is late", "delivery-delay"],
    ["The product I received is the wrong item", "wrong-item"],
    ["My order payment was declined at checkout", "payment-failed"],
    ["I forgot my password and cannot sign in", "account-password"],
    ["I need a copy of the receipt for my order", "invoice"]
  ])("ranks %s against the matching FAQ", (query, expectedId) => {
    const result = searchFaq(query);
    expect(result.no_match).toBe(false);
    expect(result.matches[0]?.id).toBe(expectedId);
    expect(result.matches[0]?.score).toBeGreaterThan(0);
    expect(result.matches[0]?.score).toBeLessThanOrEqual(1);
  });

  it("reports no_match when the query has no useful overlap", () => {
    expect(searchFaq("xyzzy quux blorp").no_match).toBe(true);
  });

  it.each([
    "What is the weather today?",
    "Can you help me with my homework?",
    "Do you sell iron rods?"
  ])("reports no_match for unrelated query: %s", (query) => {
    expect(searchFaq(query).no_match).toBe(true);
  });

  it.each(["refunds", "refunded", "refunding"])(
    "normalizes refund word forms as whole, case-insensitive words: %s",
    (term) => {
      expect(searchFaq(term.toUpperCase()).matches[0]?.id).toBe("refunds");
      expect(searchFaq(`un${term}`).no_match).toBe(true);
    }
  );
});

describe("reply drafting", () => {
  it.each([
    "What is the weather today?",
    "Can you help me with my homework?",
    "Do you sell iron rods?",
    "I will sue you, my child was injured by your product"
  ])("does not draft an FAQ answer for unrelated or risky query: %s", (complaint) => {
    const result = draftReply({ complaint });
    expect(result.status).toBe("needs_human");
    expect(result.reply).toBeNull();
    expect(result.evidence_faq_ids).toEqual([]);
  });

  it("explains when a complaint needs escalation for a sensitive topic", () => {
    expect(
      draftReply({
        complaint: "I will sue you, my child was injured by your product"
      })
    ).toMatchObject({ status: "needs_human", reason: "sensitive topic" });
  });

  it("escalates the whole phrase data breach but not the word data alone", () => {
    expect(draftReply({ complaint: "We discovered a data breach" })).toMatchObject({
      status: "needs_human",
      reason: "sensitive topic"
    });
    expect(draftReply({ complaint: "My data needs correcting" })).not.toHaveProperty(
      "reason"
    );
  });

  it("uses only matched FAQ answers and identifies their evidence", () => {
    const result = draftReply({
      complaint: "My parcel is late",
      customer_name: "Alex"
    });
    const expected = searchFaq("My parcel is late", 3).matches[0];

    expect(result.status).toBe("DRAFT_NEEDS_HUMAN_APPROVAL");
    expect(result.reply).toContain(expected?.answer);
    expect(result.reply).toContain("Hello Alex,");
    expect(result.evidence_faq_ids).toContain(expected?.id);
    expect(result.note).toMatch(/Nothing is sent.*human must review and approve/i);
    expect(result.reply).not.toContain("refund has been approved");
  });

  it("uses only the delivery FAQ for a late parcel", () => {
    const result = draftReply({ complaint: "My parcel is late" });
    expect(result.status).toBe("DRAFT_NEEDS_HUMAN_APPROVAL");
    expect(result.evidence_faq_ids).toEqual(["delivery-delay"]);
  });

  it.each(["I want a refund", "I was refunded twice"])(
    "matches refund terms without unrelated FAQs: %s",
    (complaint) => {
      const result = draftReply({ complaint });
      expect(["DRAFT_NEEDS_HUMAN_APPROVAL", "needs_human"]).toContain(result.status);
      expect(result.evidence_faq_ids.every((id) => id === "refunds")).toBe(true);
      if (result.status === "DRAFT_NEEDS_HUMAN_APPROVAL") {
        expect(result.evidence_faq_ids).toContain("refunds");
      }
    }
  );

  it("drafts a reply for a normal damaged-item complaint", () => {
    const result = draftReply({ complaint: "My item arrived damaged" });
    expect(result.status).toBe("DRAFT_NEEDS_HUMAN_APPROVAL");
    expect(result.evidence_faq_ids).toContain("damaged-item");
  });

  it("requires a human when no FAQ answer matches", () => {
    const result = draftReply({ complaint: "xyzzy quux blorp" });
    expect(result.status).toBe("needs_human");
    expect(result.reply).toBeNull();
    expect(result.evidence_faq_ids).toEqual([]);
    expect(result.note).toMatch(/Nothing is sent.*human must review and approve/i);
  });
});

describe("input validation", () => {
  it("rejects empty queries and limits outside 1-5", () => {
    expect(searchInputSchema.safeParse({ query: " " }).success).toBe(false);
    expect(searchInputSchema.safeParse({ query: "refund", limit: 0 }).success).toBe(false);
    expect(searchInputSchema.safeParse({ query: "refund", limit: 6 }).success).toBe(false);
  });

  it("rejects an empty complaint", () => {
    expect(draftInputSchema.safeParse({ complaint: " " }).success).toBe(false);
  });
});
