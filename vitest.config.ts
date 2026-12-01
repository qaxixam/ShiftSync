import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  esbuild: { jsx: "automatic" }, // Next compiles JSX itself; tests need it switched on here
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  test: {
    environment: "node", // component and DOM tests opt in with a "@vitest-environment jsdom" comment
    include: ["tests/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/setup.ts"],
    env: { JWT_SECRET: "test-secret-for-vitest-only-0123456789abcdef" },
    clearMocks: true,
    coverage: {
      provider: "v8",
      // The code that carries logic. Pages are covered by the API checks and by use, not by unit tests.
      include: ["lib/**/*.{ts,tsx}", "components/**/*.tsx", "proxy.ts"],
      // Thin connectors to MongoDB and Redis: nothing to unit test without those services.
      exclude: ["lib/mongodb.ts", "lib/redis.ts", "lib/queue.ts", "**/*.d.ts"],
      reporter: ["text-summary", "text", "lcov", "json-summary"],
      reportsDirectory: "coverage",
      // A floor, set just under today's numbers (about 64%). It cannot go down unnoticed; raise it as tests are added.
      // The login-check file carries the security rules, so it is held to a much higher bar.
      thresholds: {
        statements: 60,
        branches: 60,
        functions: 45,
        lines: 60,
        "proxy.ts": { statements: 90, branches: 90, functions: 90, lines: 90 },
      },
    },
  },
});
