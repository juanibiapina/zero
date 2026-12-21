import { createDashboardApp } from "./dashboard-app";
import type { Env } from "./types";

const DASH_HOST = "dash.zeroapps.dev";
const API_HOST = "api.zeroapps.dev";

// Built once per env object instead of on every request; keyed on env because
// the app captures env's bindings when it is built.
const apps = new WeakMap<Env, ReturnType<typeof createDashboardApp>>();

function appFor(env: Env) {
  let app = apps.get(env);
  if (!app) {
    app = createDashboardApp(env);
    apps.set(env, app);
  }
  return app;
}

function notFound() {
  return new Response("Not found", { status: 404 });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    const app = appFor(env);
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const isDashboardRequest = isLocal || url.hostname === DASH_HOST;

    if (url.hostname === API_HOST) {
      if (url.pathname === "/ping" || url.pathname.startsWith("/vault/v1/")) {
        return app.fetch(request, env, ctx);
      }
      return notFound();
    }

    if (isDashboardRequest && (url.pathname === "/ping" || url.pathname.startsWith("/api/"))) {
      return app.fetch(request, env, ctx);
    }

    return notFound();
  },
};
