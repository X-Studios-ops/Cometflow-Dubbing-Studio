import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Transformers.js references its ONNX runtime WASM through `new URL(...)`, so
 * Vite copies a 21.6 MB file into the build. At runtime the library loads the
 * same file from jsDelivr instead (its default `wasmPaths`), so the copy in
 * `dist` would never be requested. Dropping it keeps the static deploy small.
 */
function dropUnusedOnnxRuntimeAsset(): Plugin {
  return {
    name: "cometflow-drop-unused-ort-wasm",
    apply: "build",
    generateBundle(_options, bundle) {
      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type === "asset" && /(^|\/)ort-wasm-simd-threaded[^/]*\.wasm$/.test(fileName)) {
          delete bundle[fileName];
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), dropUnusedOnnxRuntimeAsset()],
  build: {
    target: "es2022",
    sourcemap: false,
    // The only large chunk is kokoro-js (about 2.2 MB, loaded on demand when
    // speech starts). The landing page and studio shell stay around 300 KB.
    chunkSizeWarningLimit: 2300,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
