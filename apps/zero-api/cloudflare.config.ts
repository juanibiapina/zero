import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

const POSTHOG_PROJECT_TOKEN = "phc_ob5U9VaLGCNdQaJaQUKcYpk32xqCi5VLzctiHaPvviak";

export default defineConfig({
  worker: {
    name: "zero-api",
    compatibilityDate: "2026-06-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    limits: { cpuMs: 300000 },
    observability: { enabled: true },
    triggers: [
      triggers.fetch({ pattern: "zero.juanibiapina.dev/api/*", zone: "juanibiapina.dev" }),
      triggers.fetch({ pattern: "zero.juanibiapina.dev/mcp*", zone: "juanibiapina.dev" }),
      triggers.fetch({ pattern: "zero.juanibiapina.dev/.well-known/*", zone: "juanibiapina.dev" }),
    ],
    env: {
      CLERK_PUBLISHABLE_KEY: bindings.secret(),
      CLERK_SECRET_KEY: bindings.secret(),
      CLERK_WEBHOOK_SIGNING_SECRET: bindings.secret(),
      DISCORD_SIGNUP_WEBHOOK_URL: bindings.secret(),
      ENVIRONMENT: bindings.secret(),
      OPENAI_API_KEY: bindings.secret(),
      TYPESAFE_API_KEY: bindings.secret(),
      // Error tracking. A PostHog project token can only write events, so it is
      // public config rather than a secret.
      POSTHOG_HOST: bindings.text("https://eu.i.posthog.com"),
      POSTHOG_PROJECT_TOKEN: bindings.text(POSTHOG_PROJECT_TOKEN),
      ANALYTICS: bindings.analyticsEngineDataset({ name: "zero-events" }),
      USER_DO: bindings.durableObject({ worker: "zero-api", exportName: "UserDO" }),
      TASK_DO: bindings.durableObject({ worker: "zero-api", exportName: "TaskDO" }),
    },
    exports: {
      UserDO: exports.durableObject({ storage: "sqlite" }),
      TaskDO: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
