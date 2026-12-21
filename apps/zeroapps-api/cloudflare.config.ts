import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

const POSTHOG_PROJECT_TOKEN = "phc_ob5U9VaLGCNdQaJaQUKcYpk32xqCi5VLzctiHaPvviak";

export default defineConfig({
  worker: {
    name: "zeroapps-api",
    compatibilityDate: "2025-07-09",
    compatibilityFlags: ["nodejs_als", "nodejs_compat"],
    entrypoint,
    observability: { enabled: true },
    domains: ["api.zeroapps.dev"],
    triggers: [
      triggers.fetch({ pattern: "dash.zeroapps.dev/api/*", zone: "zeroapps.dev" }),
      triggers.fetch({ pattern: "dash.zeroapps.dev/ping*", zone: "zeroapps.dev" }),
    ],
    env: {
      CLERK_PUBLISHABLE_KEY: bindings.secret(),
      CLERK_SECRET_KEY: bindings.secret(),
      CLERK_WEBHOOK_SIGNING_SECRET: bindings.secret(),
      DISCORD_SIGNUP_WEBHOOK_URL: bindings.secret(),
      ENVIRONMENT: bindings.secret(),
      MASTER_KEY: bindings.secret(),
      // Error tracking. A PostHog project token can only write events, so it is
      // public config rather than a secret.
      POSTHOG_HOST: bindings.text("https://eu.i.posthog.com"),
      POSTHOG_PROJECT_TOKEN: bindings.text(POSTHOG_PROJECT_TOKEN),
      APIKEYS: bindings.kv({ id: "7c218b0980404d559204b24f9e0f1a47" }),
      ORGDO: bindings.durableObject({ worker: "zeroapps-api", exportName: "OrgDO" }),
      PROJECTVAULTDO: bindings.durableObject({ worker: "zeroapps-api", exportName: "ProjectVaultDO" }),
      VAULT_RATE_LIMITER: bindings.rateLimit({ namespace: "2001", simple: { limit: 100, period: 60 } }),
      CI_TOKEN_RATE_LIMITER: bindings.rateLimit({ namespace: "4001", simple: { limit: 20, period: 60 } }),
    },
    exports: {
      OrgDO: exports.durableObject({ storage: "sqlite" }),
      ProjectVaultDO: exports.durableObject({ storage: "sqlite" }),
      // ZeroErrors was removed; this deletes the class and its stored issues.
      ErrorsDO: exports.durableObject({ state: "deleted" }),
    },
  },
});
