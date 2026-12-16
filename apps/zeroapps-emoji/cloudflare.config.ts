import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/worker.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "zeroapps-emoji",
    compatibilityDate: "2026-06-01",
    entrypoint,
    observability: { enabled: true },
    assets: {
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/*"],
    },
    domains: ["emoji.zeroapps.dev"],
    env: {
      TYPESAFE_API_KEY: bindings.secret(),
      PER_IP: bindings.rateLimit({ namespace: "5001", simple: { limit: 20, period: 60 } }),
      GLOBAL: bindings.rateLimit({ namespace: "5002", simple: { limit: 30, period: 60 } }),
    },
  },
});
