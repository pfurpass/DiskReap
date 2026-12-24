import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  // Fester Port, weil tauri.conf.json darauf verweist.
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**", "**/tui/**"] } },
});
