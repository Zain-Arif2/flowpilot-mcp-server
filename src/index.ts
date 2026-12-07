#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  completeFaqId,
  FAQ_MIME_TYPE,
  listFaqResources,
  readAllFaqs,
  readFaqEntry
} from "./faq-resources.js";
import { draftInputSchema, draftToolSchema, searchInputSchema, searchToolSchema } from "./schemas.js";
import { draftReplyTool, searchFaqTool } from "./tool-handlers.js";

function errorResult(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }]
  };
}

export function createServer(): McpServer {
  const server = new McpServer({
    name: "flowpilot-mcp-server",
    version: "1.0.0"
  });

  server.registerTool(
    "search_faq",
    {
      description: "Search the fictional shop FAQ using deterministic text relevance.",
      inputSchema: searchToolSchema,
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async (rawInput) => {
      const parsed = searchInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return errorResult(parsed.error.issues[0]?.message ?? "Invalid search input.");
      }

      return searchFaqTool(parsed.data);
    }
  );

  server.registerTool(
    "draft_reply",
    {
      description:
        "Create a draft from matched FAQ answers only. It never sends messages.",
      inputSchema: draftToolSchema,
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async (rawInput) => {
      const parsed = draftInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return errorResult(parsed.error.issues[0]?.message ?? "Invalid draft input.");
      }

      return draftReplyTool(parsed.data);
    }
  );

  server.resource(
    "faq-all",
    "faq://all",
    { description: "All fictional shop FAQ entries.", mimeType: FAQ_MIME_TYPE },
    async (uri) => readAllFaqs(uri)
  );

  server.resource(
    "faq-entry",
    new ResourceTemplate("faq://{id}", {
      list: async () => ({ resources: listFaqResources() }),
      complete: {
        id: async (value) => completeFaqId(value)
      }
    }),
    { description: "A single FAQ entry, addressed by its id.", mimeType: FAQ_MIME_TYPE },
    async (uri, variables) => readFaqEntry(uri, { id: String(variables.id) })
  );

  return server;
}

export async function main(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("FlowPilot FAQ MCP server started on stdio.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error("Failed to start FlowPilot FAQ MCP server:", error);
    process.exitCode = 1;
  });
}
