import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Built into ../planner, which GitHub Pages serves next to the electrical walkthrough.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "../planner", emptyOutDir: true, rolldownOptions: { input: ["index.html", "inspiration.html"] } },
  server: { fs: { allow: [".."] } },
})
