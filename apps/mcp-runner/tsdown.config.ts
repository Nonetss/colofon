import { defineConfig } from "tsdown"

export default defineConfig({
  entry: "./src/index.ts",
  format: "esm",
  outDir: "./dist",
  clean: true,
  // Deployable app, not a library: see apps/backend/tsdown.config.ts.
  dts: false,
  // The runtime image ships no node_modules, so every dependency is inlined.
  deps: {
    alwaysBundle: () => true,
  },
})
