import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { parseOnlyMermaid } from "./vite.config";

const textImports = (): Plugin => ({
  name: "text-imports",
  enforce: "pre",
  load(id) {
    const path = id.split("?")[0];
    if (path.endsWith(".sql")) {
      return `export default ${JSON.stringify(readFileSync(path, "utf8"))};`;
    }
  },
});

export default defineConfig({
  plugins: [textImports()],
  resolve: { alias: parseOnlyMermaid },
  test: {
    include: ["src/**/*.test.ts"],
    // Bundle Mermaid like the Worker build does, so its DOMPurify import takes the alias.
    server: { deps: { inline: ["mermaid"] } },
  },
});
