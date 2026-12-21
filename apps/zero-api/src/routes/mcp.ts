import {
  authorizationServerMetadataHandler,
  mcpAuth,
  protectedResourceMetadataHandler,
} from "@clerk/mcp-tools/hono";
import { Hono, type Context, type MiddlewareHandler } from "hono";

import { getTaskDO } from "../TaskDO/stub";
import type { Env } from "../types";

// The MCP endpoint on the origin the request came to. Clerk checks that an
// access token's audience is this URL, so clients must request their token
// for it, as the protected resource metadata tells them to.
const resourceUrlOf = (c: Context) => new URL("/mcp", c.req.url).href;

// The Clerk handlers take their resource URL when they are built, so build
// one per origin and reuse it.
function perResource<T>(build: (resourceUrl: string) => T) {
  const built = new Map<string, T>();
  return (c: Context) => {
    const resourceUrl = resourceUrlOf(c);
    let handler = built.get(resourceUrl);
    if (!handler) {
      handler = build(resourceUrl);
      built.set(resourceUrl, handler);
    }
    return handler;
  };
}

// Every MCP request needs a token: Zero's MCP server has nothing public.
const discoverable = false;
// The scopes clients request, named in the 401 challenge and the metadata.
const challengeScopes = ["profile", "email"];
const TEST_TOKEN_LIFETIME_SECONDS = 3600;

const testAuth = perResource((resourceUrl) => mcpAuth({
  resourceUrl,
  discoverable,
  challengeScopes,
  verifyToken: async (token) => ({
    token,
    clientId: "test",
    scopes: [],
    expiresAt: Math.floor(Date.now() / 1000) + TEST_TOKEN_LIFETIME_SECONDS,
    extra: { userId: token },
  }),
}));

const clerkAuth = perResource((resourceUrl) => mcpAuth({ resourceUrl, discoverable, challengeScopes }));

const authenticate: MiddlewareHandler<{ Bindings: Env }> = async (c, next) =>
  (c.env.ENVIRONMENT === "test" ? testAuth(c) : clerkAuth(c))(c, next);

const resourceMetadata = perResource((resourceUrl) =>
  protectedResourceMetadataHandler({ resourceUrl, challengeScopes }));

export const createMcpRoutes = () => {
  const router = new Hono<{ Bindings: Env }>();
  const serveResourceMetadata = (c: Context) => resourceMetadata(c)(c);

  router.get("/.well-known/oauth-protected-resource/mcp", serveResourceMetadata);
  router.get("/.well-known/oauth-protected-resource", serveResourceMetadata);
  router.get("/.well-known/oauth-authorization-server", authorizationServerMetadataHandler());

  router.on(["GET", "DELETE"], "/mcp", authenticate, (c) => c.json({ error: "Method not allowed" }, 405, { Allow: "POST" }));
  router.post("/mcp", authenticate, (c): Response | Promise<Response> => {
    const userId = c.get("mcpAuth")?.extra?.userId;
    if (typeof userId !== "string" || !userId) return c.json({ error: "Unauthorized" }, 401);
    // The user's TaskDO runs the MCP server, so its CPU is Durable Object
    // CPU and stays out of this Worker request's limit.
    return getTaskDO(c.env, userId).serveMcp(c.req.raw, userId);
  });

  return router;
};
