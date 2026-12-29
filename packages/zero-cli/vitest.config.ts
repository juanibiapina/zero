import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Most command tests start the real CLI as a new process. On a CI runner
    // busy with other suites that can exceed vitest's 5s default.
    testTimeout: 30_000,
  },
});
