import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "zero-web",
    compatibilityDate: "2026-10-01",
    workersDev: false,
    previewUrls: false,
    assets: { notFoundHandling: "single-page-application" },
    domains: ["zero.juanibiapina.dev"],
  },
});
