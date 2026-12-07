import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { draftInputSchema, searchInputSchema } from "./schemas.js";
import {
  completeFaqId,
  FAQ_MIME_TYPE,
  listFaqResources,
  readAllFaqs,
  readFaqEntry
} from "./faq-resources.js";
import { draftReplyTool, searchFaqTool } from "./tool-handlers.js";
import { MCP_STATUS } from "./status.js";

export function registerTools(server: McpServer): void {
  server.registerTool(
    "search_faq",
    {
      description: `Search the fictional shop FAQ. Status is ${MCP_STATUS.MATCHES_FOUND} when results are relevant and ${MCP_STATUS.NO_MATCH} otherwise.`,
      inputSchema: searchInputSchema,
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async (input) => searchFaqTool(input)
  );

  server.registerTool(
    "draft_reply",
    {
      description: `Create a draft from matched FAQ answers only. Status ${MCP_STATUS.DRAFT_READY} still requires human approval; otherwise it returns ${MCP_STATUS.NEEDS_HUMAN}. It never sends messages.`,
      inputSchema: draftInputSchema,
      annotations: { readOnlyHint: true, openWorldHint: false }
    },
    async (input) => draftReplyTool(input)
  );

  server.registerResource(
    "faq-all",
    "faq://all",
    { description: "All fictional shop FAQ entries.", mimeType: FAQ_MIME_TYPE },
    async (uri) => readAllFaqs(uri)
  );

  server.registerResource(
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
}
