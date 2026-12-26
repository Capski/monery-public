import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  test: { include: ["tests/**/*.test.ts"], env: { LOCAL_DB: "memory", SAMPLE_DATA: "off", DATABASE_URL: "" } },
});
