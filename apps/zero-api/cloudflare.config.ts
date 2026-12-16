import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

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
      ZERO_API_KEY: bindings.secret(),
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
