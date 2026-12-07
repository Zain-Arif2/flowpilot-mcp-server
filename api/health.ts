import { SERVER_VERSION } from "../src/version.js";

export default {
  fetch(request: Request): Response {
    if (request.method !== "GET") {
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET" }
      });
    }
    return Response.json(
      { status: "ok", version: SERVER_VERSION },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
};
