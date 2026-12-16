import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "zeroapps-landing",
    compatibilityDate: "2026-06-24",
    assets: { notFoundHandling: "404-page" },
    domains: ["zeroapps.dev"],
  },
});
