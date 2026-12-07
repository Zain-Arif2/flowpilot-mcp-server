import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createServer } from "../src/index.js";

describe("MCP server", () => {
  const clients: Client[] = [];
  const servers: ReturnType<typeof createServer>[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
    await Promise.all(servers.splice(0).map((server) => server.close()));
  });

  it("lists tools/resources and calls both tools in-process", async () => {
    const server = createServer();
    const client = new Client({ name: "test-client", version: "1.0.0" });
    servers.push(server);
    clients.push(client);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport)
    ]);

    const tools = await client.listTools();
    const resources = await client.listResources();
    const templates = await client.listResourceTemplates();

    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
      "draft_reply",
      "search_faq"
    ]);
    for (const tool of tools.tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.openWorldHint).toBe(false);
    }
    expect(resources.resources).toHaveLength(13);
    expect(resources.resources.map((resource) => resource.uri)).toContain("faq://all");
    expect(templates.resourceTemplates).toHaveLength(1);
    expect(templates.resourceTemplates[0]?.uriTemplate).toBe("faq://{id}");

    const search = await client.callTool({
      name: "search_faq",
      arguments: { query: "parcel is delayed" }
    });
    const draft = await client.callTool({
      name: "draft_reply",
      arguments: { complaint: "parcel is delayed" }
    });
    const allFaqs = await client.readResource({ uri: "faq://all" });
    const oneFaq = await client.readResource({ uri: "faq://refunds" });
    const completions = await client.complete({
      ref: { type: "ref/resource", uri: "faq://{id}" },
      argument: { name: "id", value: "ref" }
    });

    expect(search.isError).not.toBe(true);
    expect(draft.isError).not.toBe(true);
    expect(allFaqs.contents[0]?.mimeType).toBe("application/json");
    expect(JSON.parse(allFaqs.contents[0]?.text ?? "[]")).toHaveLength(12);
    expect(oneFaq.contents[0]?.mimeType).toBe("application/json");
    expect(JSON.parse(oneFaq.contents[0]?.text ?? "{}").id).toBe("refunds");
    expect(completions.completion.values).toContain("refunds");
  });

  it("returns isError for invalid tool arguments", async () => {
    const server = createServer();
    const client = new Client({ name: "validation-client", version: "1.0.0" });
    servers.push(server);
    clients.push(client);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport)
    ]);

    const emptyQuery = await client.callTool({
      name: "search_faq",
      arguments: { query: " " }
    });
    const badLimit = await client.callTool({
      name: "search_faq",
      arguments: { query: "refund", limit: 9 }
    });
    const emptyComplaint = await client.callTool({
      name: "draft_reply",
      arguments: { complaint: "" }
    });

    expect(emptyQuery.isError).toBe(true);
    expect(badLimit.isError).toBe(true);
    expect(emptyComplaint.isError).toBe(true);
    expect(JSON.stringify(emptyQuery.content)).toContain("query must not be empty");
    expect(JSON.stringify(badLimit.content)).toContain("less than or equal to 5");
  });
});
