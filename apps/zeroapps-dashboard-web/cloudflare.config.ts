import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "zeroapps-dashboard-web",
    compatibilityDate: "2026-10-01",
    workersDev: false,
    previewUrls: false,
    assets: { notFoundHandling: "single-page-application" },
    domains: ["dash.zeroapps.dev"],
  },
});
