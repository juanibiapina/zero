import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [cloudflare({ inspectorPort: 9234 })],
  build: { sourcemap: true },
  server: { port: 5184, strictPort: true, watch: { ignored: ["**/.dev.vars"] } },
});
