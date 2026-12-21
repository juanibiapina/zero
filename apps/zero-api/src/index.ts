import { createApp } from "./app";
import type { Env } from "./types";

// The first process.env read in an isolate costs ~4 ms of CPU, and Clerk reads
// it on every token check. Reading it at startup keeps that out of request CPU.
void globalThis.process?.env;

// Built once per isolate: building the router and its OpenAPI schemas costs
// more CPU than serving a request.
const app = createApp();

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    return app.fetch(req, env, ctx);
  },
};

// One instance per signed-in account, keyed by the Clerk user id: the user's
// account settings.
export { UserDO } from "./UserDO/index";
// One instance per signed-in account; the sole todo authority shared by REST
// writers and synchronized local replicas.
export { TaskDO } from "./TaskDO/index";
