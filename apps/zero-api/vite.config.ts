import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    cloudflare({
      inspectorPort: 9232,
      persistState: process.env.ZERO_WORKER_PERSIST_DIR ? { path: process.env.ZERO_WORKER_PERSIST_DIR } : true,
    }),
  ],
  build: { sourcemap: true },
  server: { port: 8790, strictPort: true, watch: { ignored: ["**/.dev.vars"] } },
});
