import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { todoOperations, type OperationOutcome } from "@zero/agent-core/operations";
import { describe, expect, it, vi } from "vitest";

import { serveTodoMcp } from "./mcp";

type Run = (name: string, input: unknown, today: string) => Promise<OperationOutcome>;

async function connect(run: Run = vi.fn()) {
  const workspace = { userId: "user-abc", today: async () => "2026-03-10", run };
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
    fetch: (input, init) => serveTodoMcp(new Request(input, init), workspace),
  }));
  return client;
}

describe("todo MCP server", () => {
  it("lists one tool per catalog operation with its safety hints", async () => {
    const client = await connect();
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual(todoOperations.map((operation) => operation.name).sort());
    const deleteProject = tools.find((tool) => tool.name === "projects_delete");
    expect(deleteProject?.annotations).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    expect(tools.find((tool) => tool.name === "tasks_list")?.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((tool) => tool.name === "prompts_delete")?.annotations).toMatchObject({ destructiveHint: true });
  });

  it("runs a tool in the workspace with the user's today", async () => {
    const run = vi.fn(async () => ({ ok: true as const, changed: true, value: { id: "t1", text: "Buy milk" } }));
    const client = await connect(run);

    const result = await client.callTool({ name: "tasks_create", arguments: { text: "Buy milk" } });

    expect(run).toHaveBeenCalledWith("tasks_create", { text: "Buy milk" }, "2026-03-10");
    expect(result.structuredContent).toEqual({ id: "t1", text: "Buy milk" });
    expect(result.isError).toBeFalsy();
  });

  it("returns a model conflict as a tool error", async () => {
    const client = await connect(async () => ({ ok: false, error: "missing-project" }));
    const result = await client.callTool({ name: "tasks_create", arguments: { text: "x", parent: { kind: "project", projectId: "gone" } } });
    expect(result).toMatchObject({ isError: true, content: [{ type: "text", text: "missing-project" }] });
  });

  it("refuses a Medicine write without touching the workspace", async () => {
    const run = vi.fn();
    const client = await connect(run);
    const result = await client.callTool({ name: "medicines_edit", arguments: { id: "m1", paused: true } });
    expect(result.isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });
});
