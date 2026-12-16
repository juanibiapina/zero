import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "zeroapps-docs",
    compatibilityDate: "2026-06-24",
    assets: { notFoundHandling: "404-page" },
    domains: ["docs.zeroapps.dev"],
  },
});
