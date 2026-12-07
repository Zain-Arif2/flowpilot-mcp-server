import { describe, expect, it } from "vitest";
import { draftReply } from "../src/draft.js";
import { searchFaq } from "../src/faq.js";
import { draftInputSchema, searchInputSchema } from "../src/schemas.js";
import { MCP_STATUS } from "../src/status.js";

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
    expect(result.status).toBe(MCP_STATUS.MATCHES_FOUND);
    expect(result.matches[0]?.id).toBe(expectedId);
    expect(result.matches[0]?.score).toBeGreaterThan(0);
    expect(result.matches[0]?.score).toBeLessThanOrEqual(1);
  });

  it("reports no_match when the query has no useful overlap", () => {
    expect(searchFaq("xyzzy quux blorp")).toMatchObject({
      no_match: true,
      status: MCP_STATUS.NO_MATCH
    });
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
    "I'm suing you because my parcel is late",
    "My lawyers will contact you about my refund",
    "I got burned by the kettle, I want a refund",
    "I will sue you",
    "She sues the shop",
    "They sued us",
    "I am suing them",
    "My lawyer will call",
    "Their lawyers called",
    "This is legal",
    "The legal claim is serious",
    "We are going to court",
    "The courts are involved",
    "I called the police",
    "Police officers arrived",
    "I was injured",
    "They injure customers",
    "I have an injury",
    "There are injuries",
    "I went to the hospital",
    "The hospitals were full",
    "This is fraud",
    "The fraudulent charge",
    "This is a scam",
    "They scammed me",
    "I am being scammed",
    "That is a threat",
    "They threatened me",
    "They are threatening us",
    "This is harassment",
    "They harassed me",
    "They are harassing customers",
    "This is discrimination",
    "They discriminated against me",
    "They are discriminating",
    "My attorney is contacting you",
    "The attorneys called",
    "My solicitor will write",
    "The solicitors contacted us",
    "I am hurt",
    "She hurts her hand",
    "They are hurting me",
    "I burn easily",
    "The wires burned",
    "The kettle is burning",
    "The metal is burnt",
    "My account was hacked",
    "They hack accounts",
    "Someone is hacking my account",
    "I need a chargeback",
    "The chargebacks were denied",
    "I dispute a charge",
    "We disputed a charge",
    "I am disputing a charge",
    "This product is unsafe",
    "The products are unsafe",
    "This product is dangerous",
    "The chemicals are dangerous",
    "There is poison in it",
    "The product poisoned me",
    "I had an allergic reaction",
    "An allergic reaction occurred",
    "An ambulance is coming",
    "The ambulances arrived",
    "I contacted the regulator",
    "The regulators were informed",
    "I contacted the ombudsman",
    "The ombudsmen replied",
    "There was a data breach",
    "We found a data leak",
    "They discovered a DATA BREACH!",
    "They disclosed a DATA LEAK."
  ])("escalates sensitive language: %s", (complaint) => {
    const result = draftReply({ complaint });
    expect(result).toMatchObject({
      status: MCP_STATUS.NEEDS_HUMAN,
      reason: "sensitive topic"
    });
    expect(result.reply).toBeNull();
    expect(result.evidence_faq_ids).toEqual([]);
  });

  it.each([
    "My parcel is late",
    "I want a refund",
    "I was refunded twice",
    "I forgot my password",
    "My data needs correcting",
    "The order arrived safely",
    "Can you check my delivery status?"
  ])("does not escalate ordinary questions: %s", (complaint) => {
    expect(draftReply({ complaint })).not.toHaveProperty("reason", "sensitive topic");
  });

  it.each([
    "What is the weather today?",
    "Can you help me with my homework?",
    "Do you sell iron rods?",
    "I will sue you, my child was injured by your product"
  ])("does not draft an FAQ answer for unrelated or risky query: %s", (complaint) => {
    const result = draftReply({ complaint });
    expect(result.status).toBe(MCP_STATUS.NEEDS_HUMAN);
    expect(result.reply).toBeNull();
    expect(result.evidence_faq_ids).toEqual([]);
  });

  it("explains when a complaint needs escalation for a sensitive topic", () => {
    expect(
      draftReply({
        complaint: "I will sue you, my child was injured by your product"
      })
    ).toMatchObject({
      status: MCP_STATUS.NEEDS_HUMAN,
      reason: "sensitive topic"
    });
  });

  it("escalates the whole phrase data breach but not the word data alone", () => {
    expect(draftReply({ complaint: "We discovered a data breach" })).toMatchObject({
      status: MCP_STATUS.NEEDS_HUMAN,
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

    expect(result.status).toBe(MCP_STATUS.DRAFT_READY);
    expect(result.reply).toContain(expected?.answer);
    expect(result.reply).toContain("Hello Alex,");
    expect(result.evidence_faq_ids).toContain(expected?.id);
    expect(result.note).toMatch(/Nothing is sent.*human must review and approve/i);
    expect(result.reply).not.toContain("refund has been approved");
  });

  it("uses only the delivery FAQ for a late parcel", () => {
    const result = draftReply({ complaint: "My parcel is late" });
    expect(result.status).toBe(MCP_STATUS.DRAFT_READY);
    expect(result.evidence_faq_ids).toEqual(["delivery-delay"]);
  });

  it.each([
    "My password is late",
    "I forgot my password and my parcel is late"
  ])("returns an escalation for close matches in different topics: %s", (complaint) => {
    expect(draftReply({ complaint })).toMatchObject({
      status: MCP_STATUS.NEEDS_HUMAN,
      reason: "ambiguous topic",
      reply: null,
      evidence_faq_ids: []
    });
  });

  it("uses only the top topic match when no other topic is close", () => {
    expect(draftReply({ complaint: "My parcel is late" }).evidence_faq_ids)
      .toEqual(["delivery-delay"]);
  });

  it.each(["I want a refund", "I was refunded twice"])(
    "matches refund terms without unrelated FAQs: %s",
    (complaint) => {
      const result = draftReply({ complaint });
      expect([MCP_STATUS.DRAFT_READY, MCP_STATUS.NEEDS_HUMAN]).toContain(result.status);
      expect(result.evidence_faq_ids.every((id) => id === "refunds")).toBe(true);
      if (result.status === MCP_STATUS.DRAFT_READY) {
        expect(result.evidence_faq_ids).toContain("refunds");
      }
    }
  );

  it("drafts a reply for a normal damaged-item complaint", () => {
    const result = draftReply({ complaint: "My item arrived damaged" });
    expect(result.status).toBe(MCP_STATUS.DRAFT_READY);
    expect(result.evidence_faq_ids).toContain("damaged-item");
  });

  it("requires a human when no FAQ answer matches", () => {
    const result = draftReply({ complaint: "xyzzy quux blorp" });
    expect(result.status).toBe(MCP_STATUS.NEEDS_HUMAN);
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

  it.each([
    ["newline", "Sam,\n\nWe approved a refund"],
    ["CRLF", "Sam\r\nWe approved a refund"],
    ["tab", "Sam\tSmith"],
    ["too long", "a".repeat(61)],
    ["emoji-only", "😀"],
    ["comma", "Sam, we approved a refund"]
  ])("rejects unsafe customer name (%s)", (_label, customer_name) => {
    expect(draftInputSchema.safeParse({ complaint: "My parcel is late", customer_name }).success)
      .toBe(false);
  });

  it.each(["Zain Arif", "O'Brien-Smith", "Élodie Martin", "J. R. R. Tolkien"])(
    "accepts a safe single-line customer name: %s",
    (customer_name) => {
      expect(
        draftInputSchema.safeParse({ complaint: "My parcel is late", customer_name })
      ).toMatchObject({ success: true });
    }
  );

  it("limits complaints to 5,000 characters and search queries to 500", () => {
    expect(draftInputSchema.safeParse({ complaint: "x".repeat(5000) }).success).toBe(true);
    expect(draftInputSchema.safeParse({ complaint: "x".repeat(5001) }).success).toBe(false);
    expect(searchInputSchema.safeParse({ query: "x".repeat(500) }).success).toBe(true);
    expect(searchInputSchema.safeParse({ query: "x".repeat(501) }).success).toBe(false);
  });
});
