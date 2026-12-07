import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import health from "../api/health.js";
import { handleMcpRequest } from "../src/http.js";

const packageMetadata = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
) as {
  version: string;
  devDependencies: Record<string, string>;
};
const manifest = JSON.parse(
  readFileSync(new URL("../manifest.json", import.meta.url), "utf8")
) as { version: string };

describe("server version consistency", () => {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  it("reports the package version in MCPB, stdio, HTTP, and health metadata", async () => {
    const stdioClient = new Client({ name: "version-stdio-test", version: "1.0.0" });
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [resolve("dist/index.js")],
      cwd: process.cwd(),
      stderr: "pipe"
    });
    const httpClient = new Client({ name: "version-http-test", version: "1.0.0" });
    const httpTransport = new StreamableHTTPClientTransport(
      new URL("http://localhost:3000/mcp"),
      {
        fetch: (input, init) => handleMcpRequest(new Request(input, init))
      }
    );
    clients.push(stdioClient, httpClient);
    await Promise.all([
      stdioClient.connect(stdioTransport),
      httpClient.connect(httpTransport)
    ]);

    const healthResponse = health.fetch(new Request("http://localhost/health"));
    const healthBody = (await healthResponse.json()) as { version?: string };
    expect(manifest.version).toBe(packageMetadata.version);
    expect(packageMetadata.devDependencies["@anthropic-ai/mcpb"]).toMatch(
      /^\d+\.\d+\.\d+$/
    );
    expect(stdioClient.getServerVersion()?.version).toBe(packageMetadata.version);
    expect(httpClient.getServerVersion()?.version).toBe(packageMetadata.version);
    expect(healthBody.version).toBe(packageMetadata.version);
  });
});
