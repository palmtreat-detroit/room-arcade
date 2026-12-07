import { defineConfig } from "vite";

// Relative asset paths so the build works under https://<user>.github.io/room-arcade/
// Built into docs/ so GitHub Pages can serve it straight from the main branch.
export default defineConfig({
    base: "./",
    build: { outDir: "docs", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
