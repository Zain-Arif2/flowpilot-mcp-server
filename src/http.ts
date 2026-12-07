import { createMcpHandler } from "mcp-handler";
import { registerTools } from "./register-tools.js";
import { SERVER_VERSION } from "./version.js";

const MAX_REQUEST_BYTES = 64 * 1024;
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const MAX_RATE_LIMIT_KEYS = 10_000;
const INSPECTOR_ORIGINS = new Set([
  "http://localhost:6274",
  "http://127.0.0.1:6274"
]);

const requestCounts = new Map<string, { startedAt: number; count: number }>();
const mcpHandler = createMcpHandler(
  (server) => registerTools(server),
  {
    serverInfo: { name: "flowpilot-mcp-server", version: SERVER_VERSION },
    maxSubscriptions: 0,
    verboseLogs: false
  }
);

function isAllowedOrigin(request: Request, origin: string): boolean {
  try {
    return origin === new URL(request.url).origin || INSPECTOR_ORIGINS.has(origin);
  } catch {
    return false;
  }
}

function corsHeaders(origin: string | null): Headers {
  const headers = new Headers();
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Accept, Content-Type, MCP-Protocol-Version, Mcp-Method, Mcp-Name"
  );
  headers.set("Access-Control-Expose-Headers", "MCP-Protocol-Version, Mcp-Session-Id");
  headers.set("Access-Control-Max-Age", "600");
  return headers;
}

function jsonResponse(status: number, message: string, origin: string | null): Response {
  const headers = corsHeaders(origin);
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify({ error: message }), { status, headers });
}

function getClientKey(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  return forwardedFor?.split(",").map((address) => address.trim()).filter(Boolean).at(-1) ?? "unknown";
}

function rateLimitResponse(request: Request, now = Date.now()): Response | undefined {
  const clientKey = getClientKey(request);
  let bucket = requestCounts.get(clientKey);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    bucket = { startedAt: now, count: 0 };
    requestCounts.set(clientKey, bucket);
  }

  for (const [key, value] of requestCounts) {
    if (now - value.startedAt >= RATE_WINDOW_MS) {
      requestCounts.delete(key);
    }
  }
  while (requestCounts.size > MAX_RATE_LIMIT_KEYS) {
    const oldestKey = requestCounts.keys().next().value;
    if (oldestKey === undefined) break;
    requestCounts.delete(oldestKey);
  }

  bucket.count += 1;
  if (bucket.count <= RATE_LIMIT) return undefined;

  const retryAfter = Math.max(
    1,
    Math.ceil((bucket.startedAt + RATE_WINDOW_MS - now) / 1000)
  );
  const response = jsonResponse(429, "Rate limit exceeded.", request.headers.get("origin"));
  response.headers.set("Retry-After", String(retryAfter));
  return response;
}

async function readLimitedBody(request: Request): Promise<Uint8Array | undefined> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return undefined;
  }

  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function appendCors(response: Response, origin: string | null): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of corsHeaders(origin)) {
    if (name === "vary" && headers.has("Vary")) {
      headers.set("Vary", `${headers.get("Vary")}, ${value}`);
    } else {
      headers.set(name, value);
    }
  }
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== "/mcp" && url.pathname !== "/api/mcp") {
    return jsonResponse(404, "Not found.", null);
  }

  const host = request.headers.get("host");
  if (host && host.toLowerCase() !== url.host.toLowerCase()) {
    return jsonResponse(403, "Invalid Host header.", null);
  }

  const origin = request.headers.get("origin");
  if (origin && !isAllowedOrigin(request, origin)) {
    return jsonResponse(403, "Invalid Origin header.", null);
  }

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(origin)
    });
  }

  if (request.method !== "GET" && request.method !== "POST") {
    const response = jsonResponse(405, "Method not allowed.", origin);
    response.headers.set("Allow", "GET, POST, OPTIONS");
    return response;
  }

  const limited = rateLimitResponse(request);
  if (limited) return limited;

  if (request.method === "GET") {
    return appendCors(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Method not allowed." },
          id: null
        }),
        {
          status: 405,
          headers: { "Content-Type": "application/json", Allow: "POST, OPTIONS" }
        }
      ),
      origin
    );
  }

  const body = await readLimitedBody(request);
  if (!body) return jsonResponse(413, "Request body exceeds 64 KiB.", origin);

  let requestBody: ArrayBuffer | undefined;
  if (body.byteLength > 0) {
    requestBody = new ArrayBuffer(body.byteLength);
    new Uint8Array(requestBody).set(body);
  }
  const boundedRequest = new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: requestBody
  });
  return appendCors(await mcpHandler(boundedRequest), origin);
}
