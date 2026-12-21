import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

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
  test: {
    include: ["src/**/*.test.ts"],
  },
});
