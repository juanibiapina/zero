import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { todoOperations, type OperationOutcome } from "@zero/agent-core/operations";

import { log } from "../log";

// What the MCP server needs from the user's todo workspace.
export interface McpWorkspace {
  userId: string;
  today(): Promise<string>;
  run(name: string, input: unknown, today: string): Promise<OperationOutcome>;
}

const INSTRUCTIONS =
  "Zero's todo workspace for the signed-in user: Tasks, Projects, Waiting conditions, Shopping list, Medicines, and Recordings (voice notes with transcripts). " +
  "Changes sync to the user's phone and web app immediately. Medicines are read-only here, and Recordings can only be marked handled; the user changes them in the Zero app. " +
  "A Task can wait for another Task, a Project, or a Waiting condition (tasks_add_blocker); Home shows only Tasks nothing blocks. " +
  "To ask the user something and get the answer later, create a Prompt with prompts_create and wait for it with prompts_wait. " +
  "Write each Task in about 5 words naming the action, like \"Pay the court bill\"; put details in the Project description. " +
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
// Ajv instance, which costs CPU on every MCP request.
const jsonSchemaValidator = new CfWorkerJsonSchemaValidator();

function createTodoMcpServer(workspace: McpWorkspace): McpServer {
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
      const today = await workspace.today();
      const outcome = await workspace.run(operation.name, input, today);
      log("mcp_tool_called", { clerk_user_id: workspace.userId, tool: operation.name, ok: outcome.ok });
      return toolResult(outcome);
    });
  }
  return server;
}

// Answers one MCP POST with a fresh stateless server. The transport closes
// when the response body ends, which for an SSE response is after the tool
// result is written.
export async function serveTodoMcp(request: Request, workspace: McpWorkspace): Promise<Response> {
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  try {
    await createTodoMcpServer(workspace).connect(transport);
    const response = await transport.handleRequest(request);
    if (!response.body) {
      await transport.close();
      return response;
    }
    const { readable, writable } = new TransformStream();
    response.body.pipeTo(writable).finally(() => transport.close()).catch(() => undefined);
    return new Response(readable, { status: response.status, headers: response.headers });
  } catch (error) {
    await transport.close().catch(() => undefined);
    throw error;
  }
}
