/// <reference types="vitest/config" />
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The dev proxy mirrors production, where the API itself serves this build
// same-origin from manga-tracker-api/public (no CORS in either mode).
export default defineConfig({
  // React Compiler memoises every component at build time. Measured on the
  // real library with React's profiling build: render time cut about 4x while
  // scrolling the grid and 2-3x when switching tabs (see the harness decision).
  // @babel/core stays on 7: babel-plugin-react-compiler 1.0 is built on
  // @babel/types 7, and under Babel 8 it skipped CoverImage.
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  server: {
    proxy: {
      "/api": "http://localhost:5150",
      "/health": "http://localhost:5150",
    },
  },
  test: {
    environment: "happy-dom",
    setupFiles: ["./test-setup.ts"],
  },
});
