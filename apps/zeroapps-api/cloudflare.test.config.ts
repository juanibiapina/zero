import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "zeroapps-api",
    compatibilityDate: "2025-07-09",
    compatibilityFlags: ["nodejs_als", "nodejs_compat"],
    entrypoint,
    observability: { enabled: true },
    env: {
      CLERK_PUBLISHABLE_KEY: bindings.text("pk_test_Y2xlcmsudGVzdCQ="),
      CLERK_SECRET_KEY: bindings.text("sk_test_host_dispatch"),
      CLERK_WEBHOOK_SIGNING_SECRET: bindings.text("whsec_test"),
      DISCORD_SIGNUP_WEBHOOK_URL: bindings.text("https://discord.test/webhook"),
      MASTER_KEY: bindings.text("MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="),
      APIKEYS: bindings.kv({ id: "test-apikeys" }),
      ORGDO: bindings.durableObject({ worker: "zeroapps-api", exportName: "OrgDO" }),
      PROJECTVAULTDO: bindings.durableObject({ worker: "zeroapps-api", exportName: "ProjectVaultDO" }),
      ERRORSDO: bindings.durableObject({ worker: "zeroapps-api", exportName: "ErrorsDO" }),
      VAULT_RATE_LIMITER: bindings.rateLimit({ namespace: "2001", simple: { limit: 100, period: 60 } }),
      ERRORS_RATE_LIMITER: bindings.rateLimit({ namespace: "3001", simple: { limit: 100, period: 60 } }),
      CI_TOKEN_RATE_LIMITER: bindings.rateLimit({ namespace: "4001", simple: { limit: 20, period: 60 } }),
    },
    exports: {
      OrgDO: exports.durableObject({ storage: "sqlite" }),
      ProjectVaultDO: exports.durableObject({ storage: "sqlite" }),
      ErrorsDO: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
