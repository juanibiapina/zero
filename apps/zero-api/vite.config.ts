import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export const parseOnlyMermaid = {
  dompurify: fileURLToPath(new URL("./src/prompts/dompurify-parse-only.ts", import.meta.url)),
};

export default defineConfig({
  plugins: [
    cloudflare({
      inspectorPort: 9232,
      persistState: process.env.ZERO_WORKER_PERSIST_DIR ? { path: process.env.ZERO_WORKER_PERSIST_DIR } : true,
    }),
  ],
  resolve: { alias: parseOnlyMermaid },
  build: { sourcemap: true },
  server: { port: 8790, strictPort: true, watch: { ignored: ["**/.dev.vars"] } },
});
