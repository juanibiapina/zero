import {
  authorizationServerMetadataHandler,
  mcpAuth,
  protectedResourceMetadataHandler,
  streamableHttpHandler,
} from "@clerk/mcp-tools/hono";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { todoOperations, type OperationOutcome } from "@zero/agent-core/operations";
import { Hono, type Context, type MiddlewareHandler } from "hono";

import { log } from "../log";
import { getTaskDO } from "../TaskDO/stub";
import { userToday, type ResolveToday } from "../today";
import type { Env } from "../types";

const INSTRUCTIONS =
  "Zero's todo workspace for the signed-in user: Tasks, Projects, Waiting conditions, Afters, Shopping list, Medicines, and Recordings (voice notes with transcripts). " +
  "Changes sync to the user's phone and web app immediately. Medicines are read-only here, and Recordings can only be marked handled; the user changes them in the Zero app. " +
  "To ask the user something and get the answer later, create a Prompt with prompts_create and wait for it with prompts_wait. " +
  "Read with the *_list tools before changing anything, " +
  "and refer to items by the ids they return. Dates are YYYY-MM-DD in the user's local calendar.";

function toolResult(outcome: OperationOutcome) {
  if (!outcome.ok) return { isError: true, content: [{ type: "text" as const, text: outcome.error }] };
  const text = JSON.stringify(outcome.value ?? null);
  const structured = outcome.value && typeof outcome.value === "object" && !Array.isArray(outcome.value)
    ? { structuredContent: outcome.value as Record<string, unknown> }
    : {};
  return { content: [{ type: "text" as const, text }], ...structured };
}

// Shared by every request's server: without it each McpServer builds its own
// Ajv instance, which costs Worker CPU on every MCP request.
const jsonSchemaValidator = new CfWorkerJsonSchemaValidator();

function createTodoMcpServer(env: Env, userId: string, resolveToday: ResolveToday): McpServer {
  const server = new McpServer(
    { name: "zero-todo", version: "1.0.0" },
    { instructions: INSTRUCTIONS, jsonSchemaValidator },
  );
  for (const operation of todoOperations) {
    server.registerTool(operation.name, {
      title: operation.title,
      description: operation.description,
      inputSchema: operation.input,
      annotations: {
        title: operation.title,
        readOnlyHint: operation.kind === "read",
        destructiveHint: operation.kind === "destructive",
        idempotentHint: operation.kind === "read",
        openWorldHint: false,
      },
    }, async (input) => {
      const today = await resolveToday(env, userId);
      const outcome = await getTaskDO(env, userId).runOperation(operation.name, input, today);
      log("mcp_tool_called", { clerk_user_id: userId, tool: operation.name, ok: outcome.ok });
      return toolResult(outcome);
    });
  }
  return server;
}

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

export const createMcpRoutes = ({ resolveToday = userToday }: { resolveToday?: ResolveToday } = {}) => {
  const router = new Hono<{ Bindings: Env }>();
  const serveResourceMetadata = (c: Context) => resourceMetadata(c)(c);

  router.get("/.well-known/oauth-protected-resource/mcp", serveResourceMetadata);
  router.get("/.well-known/oauth-protected-resource", serveResourceMetadata);
  router.get("/.well-known/oauth-authorization-server", authorizationServerMetadataHandler());

  router.on(["GET", "DELETE"], "/mcp", authenticate, (c) => c.json({ error: "Method not allowed" }, 405, { Allow: "POST" }));
  router.post("/mcp", authenticate, (c) => {
    const userId = c.get("mcpAuth")?.extra?.userId;
    if (typeof userId !== "string" || !userId) return c.json({ error: "Unauthorized" }, 401);
    return streamableHttpHandler(
      () => createTodoMcpServer(c.env, userId, resolveToday),
      WebStandardStreamableHTTPServerTransport,
    )(c);
  });

  return router;
};
