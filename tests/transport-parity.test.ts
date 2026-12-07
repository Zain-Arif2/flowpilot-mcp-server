import {
  Client,
  StreamableHTTPClientTransport
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { handleMcpRequest } from "../src/http.js";

describe("stdio and HTTP transport parity", () => {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  it("advertises identical tool names, descriptions, and schemas", async () => {
    const stdioClient = new Client({ name: "stdio-parity-test", version: "1.0.0" });
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [resolve("dist/index.js")],
      cwd: process.cwd(),
      stderr: "pipe"
    });
    const httpClient = new Client({ name: "http-parity-test", version: "1.0.0" });
    const httpTransport = new StreamableHTTPClientTransport(new URL("http://localhost:3000/mcp"), {
      fetch: (input, init) => handleMcpRequest(new Request(input, init))
    });
    clients.push(stdioClient, httpClient);
    await Promise.all([
      stdioClient.connect(stdioTransport),
      httpClient.connect(httpTransport)
    ]);

    const stdioTools = await stdioClient.listTools();
    const httpTools = await httpClient.listTools();
    const publicShape = (tools: typeof stdioTools) =>
      tools.tools
        .map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))
        .sort((left, right) => left.name.localeCompare(right.name));

    expect(publicShape(stdioTools)).toEqual(publicShape(httpTools));
  });

  it("rejects limit 6 and a 6 MB complaint on both transports", async () => {
    const stdioClient = new Client({ name: "stdio-validation-test", version: "1.0.0" });
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [resolve("dist/index.js")],
      cwd: process.cwd(),
      stderr: "pipe"
    });
    const httpClient = new Client({ name: "http-validation-test", version: "1.0.0" });
    const httpTransport = new StreamableHTTPClientTransport(new URL("http://localhost:3000/mcp"), {
      fetch: (input, init) => handleMcpRequest(new Request(input, init))
    });
    clients.push(stdioClient, httpClient);
    await Promise.all([
      stdioClient.connect(stdioTransport),
      httpClient.connect(httpTransport)
    ]);

    const oversizedComplaint = "x".repeat(6 * 1024 * 1024);
    for (const client of [stdioClient, httpClient]) {
      const invalidLimit = await client.callTool({
        name: "search_faq",
        arguments: { query: "refund", limit: 6 }
      }).then(
        (result) => result.isError === true,
        () => true
      );
      const oversized = await client.callTool({
        name: "draft_reply",
        arguments: { complaint: oversizedComplaint }
      }).then(
        (result) => result.isError === true,
        () => true
      );
      expect(invalidLimit).toBe(true);
      expect(oversized).toBe(true);
    }
  });
});
