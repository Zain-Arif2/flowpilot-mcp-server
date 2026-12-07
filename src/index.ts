#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { registerTools } from "./register-tools.js";
import { SERVER_VERSION } from "./version.js";

export function createServer(): McpServer {
  const server = new McpServer({
    name: "flowpilot-mcp-server",
    version: SERVER_VERSION
  });
  registerTools(server);
  return server;
}

export function main(): void {
  serveStdio(() => createServer());
  console.error("FlowPilot FAQ MCP server started on stdio.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error: unknown) {
    console.error("Failed to start FlowPilot FAQ MCP server:", error);
    process.exitCode = 1;
  }
}
