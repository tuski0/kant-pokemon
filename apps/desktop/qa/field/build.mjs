// Test-only Vite entry. Never import the fixture from the shipping desktop entry points.
import { build } from "vite";
import react from "@vitejs/plugin-react";

await build({
  configFile: false,
  root: import.meta.dirname,
  publicDir: false,
  plugins: [react()],
  build: { outDir: process.argv[2], emptyOutDir: false },
});
