# flowpilot-mcp-server

A tiny MCP server that searches a fictional online shop FAQ and drafts replies from its answers.
It uses deterministic local text ranking, exposes JSON resources, and has no message-sending capability.

## Tools and resources

| Name | Type | Description |
| --- | --- | --- |
| `search_faq` | Tool | Search FAQ entries by query; accepts optional `limit` from 1 to 5 (default 3), with status `matches_found` or `no_match`. |
| `draft_reply` | Tool | Draft a reply from matching FAQ answers, returning status `draft_ready` or `needs_human`, evidence FAQ ids, and an approval note. |
| `faq://all` | Resource | The complete FAQ as JSON. |
| `faq://{id}` | Resource template | One FAQ entry by id; ids are listed and can be completed. |

Both tools are read-only and do not access external systems.

## Install and build

Requires Node.js 20 or newer and npm.

```sh
npm install
npm run build
npm test
```

Run the server over stdio with `npm start` or `node dist/index.js`. Standard output is reserved for MCP protocol messages; startup and error logs use standard error.

## MCP Inspector

Build first, then run this exact command from the project directory:

```sh
npx @modelcontextprotocol/inspector node dist/index.js
```

In the Inspector UI, open **Tools -> List**, run `search_faq` with a query such as `parcel is late`, then run `draft_reply` with `My parcel is late`. Open **Resources -> faq://all** to inspect the FAQ JSON. The inspector launcher opens its local UI in a browser.

## Use it in VS Code (Copilot agent mode)

Open this folder in VS Code and build the server with `npm run build`. The workspace `.mcp.json` registers `flowpilot` for Copilot and makes `search_faq` and `draft_reply` available.

Run **MCP: List Servers**, select `flowpilot`, and start it. Switch Copilot Chat to **Agent** mode and enable both tools. Try prompts such as **“Search the FAQ for my parcel being late, then draft a reply”** or **“Find the damaged-item guidance and draft a response.”**

The `.vscode/mcp.json` file is also provided in VS Code's editor-managed format. Current VS Code docs mark that format as deprecated for native Copilot setup; Copilot uses the workspace-root `.mcp.json`.

## Use it online

The deployed endpoint is public and serves fake demo FAQ data only. It has no authentication, secrets, or external network calls. The MCP endpoint is `https://flowpilot-mcp-server.vercel.app/mcp`; `/health` returns a basic health check. Streamable HTTP requests use POST. GET is not used for server-sent events and returns `405`.

To test it with MCP Inspector, launch the Inspector, choose **Streamable HTTP**, and enter `https://flowpilot-mcp-server.vercel.app/mcp` as the URL.

In Claude Desktop, open **Settings -> Connectors -> Add custom connector** and enter `https://flowpilot-mcp-server.vercel.app/mcp`. The remote connection is separate from the local stdio/MCPB installation.

The endpoint limits request bodies to 64 KiB and applies a best-effort per-instance rate limit; this in-memory limit is not shared across serverless instances. For stronger protection, configure a rate-limit rule in Vercel's project-level WAF.

## Claude Desktop

### Install as a Claude Desktop extension

Build the extension package with:

```sh
npm run pack:mcpb
```

For the non-Store installer, double-click `flowpilot-mcp-server.mcpb` or install it through Claude Desktop's Extensions settings. On the MSIX/Microsoft Store build, install the `.mcpb` through **Settings > Desktop app > Extensions > Advanced settings > Install Extension**. Fully quit and restart Claude Desktop after installing.

### Windows

For the non-Store installer only, edit `%APPDATA%\Claude\claude_desktop_config.json` and add a server entry. The MSIX/Microsoft Store build ignores `mcpServers` in `claude_desktop_config.json`; use the `.mcpb` installation route above instead. Replace the path below with the absolute path to this project's `dist/index.js`; escape every backslash in JSON:

```json
{
  "mcpServers": {
    "flowpilot-mcp-server": {
      "command": "node",
      "args": ["C:\\path\\to\\flowpilot-mcp-server\\dist\\index.js"]
    }
  }
}
```

Fully quit Claude Desktop from its system-tray menu, then restart it so the configuration is reloaded.

### macOS

Add the same server entry to `~/Library/Application Support/Claude/claude_desktop_config.json`, using an absolute Unix path, for example:

```json
{
  "mcpServers": {
    "flowpilot-mcp-server": {
      "command": "node",
      "args": ["/absolute/path/to/flowpilot-mcp-server/dist/index.js"]
    }
  }
}
```

Fully quit Claude Desktop and reopen it after saving the configuration.

Example prompt: **“A customer says their parcel is late; search the FAQ and draft a reply.”**

## Safety

Replies are drafts only. Nothing is sent; a human must review and approve every `draft_ready` result. If the FAQ has no good match, `search_faq` returns `no_match` and `draft_reply` returns `needs_human` without inventing an answer. Keyword escalation is a safety net, not a guarantee; every draft still needs human approval.

## Troubleshooting

- If the server does not show up, confirm Node.js 20+, build with `npm run build`, check the config path and JSON syntax, and fully restart Claude Desktop from the tray.
- On the Windows Store/MSIX build of Claude Desktop, `mcpServers` in `claude_desktop_config.json` is ignored. Install `.mcpb` files using **Settings > Desktop app > Extensions > Advanced settings > Install Extension**.
- Server startup and error logs are written to standard error. MCP protocol messages alone are written to standard output.
- Do not add `console.log` or other standard-output logging to the stdio process; it can corrupt the MCP protocol stream.
- `npm test` includes an in-process MCP client check for tool and resource listing and tool calls.

## Design notes

- Deterministic BM25-style scoring is small, transparent, repeatable, and works entirely on the local FAQ without an AI service or network access.
- Draft-only behavior keeps the server from taking customer-facing actions. Reply text is built from matched FAQ answers, includes evidence ids, and always requires human approval.
