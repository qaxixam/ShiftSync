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
  },
});
