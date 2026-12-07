import {
  Client,
  StreamableHTTPClientTransport
} from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it } from "vitest";
import health from "../api/health.js";
import { handleMcpRequest } from "../src/http.js";
import { MCP_STATUS } from "../src/status.js";
import { SERVER_VERSION } from "../src/version.js";

function readToolJson<T>(result: {
  content: Array<{ type: string; text?: string }>;
}): T {
  const content = result.content.find((block) => block.type === "text");
  if (!content?.text) throw new Error("Expected a text tool result.");
  return JSON.parse(content.text) as T;
}

describe("stateless HTTP MCP endpoint", () => {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  it("initializes, lists tools and FAQ resources, and serves both tools", async () => {
    const client = new Client({ name: "http-test-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL("http://localhost:3000/mcp"),
      {
        fetch: (input, init) =>
          handleMcpRequest(new Request(input, init))
      }
    );
    clients.push(client);
    await client.connect(transport);

    const tools = await client.listTools();
    const resources = await client.listResources();
    const allFaqs = await client.readResource({ uri: "faq://all" });
    const search = await client.callTool({
      name: "search_faq",
      arguments: { query: "my parcel is late" }
    });
    const draft = await client.callTool({
      name: "draft_reply",
      arguments: { complaint: "My item arrived damaged" }
    });
    const unrelated = await client.callTool({
      name: "draft_reply",
      arguments: { complaint: "What is the weather today?" }
    });
    const sensitive = await client.callTool({
      name: "draft_reply",
      arguments: { complaint: "I will sue you about my order" }
    });

    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
      "draft_reply",
      "search_faq"
    ]);
    expect(resources.resources.map((resource) => resource.uri)).toContain("faq://all");
    expect(JSON.parse(allFaqs.contents[0]?.text ?? "[]")).toHaveLength(12);
    expect(readToolJson<{ matches: Array<{ id: string }> }>(search).matches[0]?.id)
      .toBe("delivery-delay");
    expect(readToolJson<{ evidence_faq_ids: string[] }>(draft).evidence_faq_ids)
      .toEqual(["damaged-item"]);
    expect(readToolJson<{ status: string }>(unrelated).status).toBe(
      MCP_STATUS.NEEDS_HUMAN
    );
    expect(readToolJson<{ status: string; reason: string }>(sensitive)).toMatchObject({
      status: MCP_STATUS.NEEDS_HUMAN,
      reason: "sensitive topic"
    });
  });

  it("returns the health response for GET and rejects other methods", async () => {
    const response = health.fetch(new Request("http://localhost/health"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "ok",
      version: SERVER_VERSION
    });

    const methodNotAllowed = health.fetch(
      new Request("http://localhost/health", { method: "POST" })
    );
    expect(methodNotAllowed.status).toBe(405);
  });

  it("rejects oversized requests and disallowed browser origins", async () => {
    const oversized = await handleMcpRequest(
      new Request("http://localhost:3000/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data: "x".repeat(65 * 1024) })
      })
    );
    expect(oversized.status).toBe(413);

    const disallowedOrigin = await handleMcpRequest(
      new Request("http://localhost:3000/mcp", {
        method: "OPTIONS",
        headers: { origin: "https://example.com" }
      })
    );
    expect(disallowedOrigin.status).toBe(403);

    const getRequest = await handleMcpRequest(
      new Request("http://localhost:3000/mcp", { method: "GET" })
    );
    expect(getRequest.status).toBe(405);
  });
});
