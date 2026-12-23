import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // The tests read the Bangla texts; language.test.ts looks at both.
    setupFiles: ["src/lib/__tests__/in-bangla.ts"],
    include: ["src/**/*.test.ts"],
  },
});
