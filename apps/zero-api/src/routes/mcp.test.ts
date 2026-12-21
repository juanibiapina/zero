import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import type { Env } from "../types";
import { createMcpRoutes } from "./mcp";
import { taskDoEnv } from "./taskdo-test-stub";

function buildApp(methods: object) {
  const env = { ...taskDoEnv(methods), ENVIRONMENT: "test" } as Env;
  const app = new Hono<{ Bindings: Env }>();
  app.route("/", createMcpRoutes());
  return async (input: RequestInfo | URL, init?: RequestInit) => app.fetch(new Request(input, init), env);
}

describe("MCP route", () => {
  it("asks an unauthenticated client to sign in through the protected resource metadata", async () => {
    const response = await buildApp({})("http://localhost/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate"))
      .toBe('Bearer resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp", scope="profile email"');
  });

  it("names the MCP endpoint as the resource, the audience tokens must carry", async () => {
    // Clerk reads the key through Hono's env(), which is process.env under Node.
    vi.stubEnv("CLERK_PUBLISHABLE_KEY", `pk_test_${btoa("clerk.example.com$")}`);
    const app = new Hono<{ Bindings: Env }>().route("/", createMcpRoutes());

    for (const path of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"]) {
      const response = await app.fetch(new Request(`https://zero.example.com${path}`), { ENVIRONMENT: "test" });
      expect(await response.json()).toMatchObject({
        resource: "https://zero.example.com/mcp",
        authorization_servers: ["https://clerk.example.com"],
        scopes_supported: ["profile", "email"],
      });
    }
    vi.unstubAllEnvs();
  });

  it("hands an authenticated POST to the caller's TaskDO and returns its response", async () => {
    const serveMcp = vi.fn(async (request: Request) => new Response(`served ${await request.text()}`, { status: 202 }));
    const response = await buildApp({ serveMcp })("http://localhost/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer user-xyz", "Content-Type": "application/json" },
      body: '{"jsonrpc":"2.0","method":"notifications/initialized"}',
    });

    expect(serveMcp).toHaveBeenCalledWith(expect.any(Request), "user-xyz");
    expect(response.status).toBe(202);
    expect(await response.text()).toBe('served {"jsonrpc":"2.0","method":"notifications/initialized"}');
  });

  it("challenges a GET without a token before refusing the method", async () => {
    const response = await buildApp({})("http://localhost/mcp");
    expect(response.status).toBe(401);
  });

  it("answers GET with 405 because the server is stateless", async () => {
    const response = await buildApp({})("http://localhost/mcp", { headers: { Authorization: "Bearer user-abc" } });
    expect(response.status).toBe(405);
  });
});
