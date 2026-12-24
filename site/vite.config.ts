import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Vorschaubild für geteilte Links. Dienste wie Chat-Programme brauchen dafür die volle Adresse.
// Für eine Kopie des Projekts: SITE_URL=https://<name>.github.io/<repository>/ make site
const siteUrl = (process.env.SITE_URL ?? "https://pfurpass.github.io/DiskReap/").replace(/\/*$/, "/");
const linkPreview: Plugin = {
  name: "link-preview",
  transformIndexHtml(html, ctx) {
    if (!siteUrl || ctx.path !== "/index.html") return html;
    const meta = (attrs: Record<string, string>) => ({ tag: "meta", attrs, injectTo: "head" as const });
    return [
      { tag: "link", attrs: { rel: "canonical", href: siteUrl }, injectTo: "head" as const },
      meta({ property: "og:type", content: "website" }),
      meta({ property: "og:url", content: siteUrl }),
      meta({ property: "og:image", content: `${siteUrl}assets/social.png` }),
      meta({ property: "og:image:width", content: "1280" }),
      meta({ property: "og:image:height", content: "640" }),
      meta({ property: "og:image:alt", content: "DiskReap: a drive drawn as coloured cubes, one per gigabyte" }),
      meta({ name: "twitter:card", content: "summary_large_image" }),
    ];
  },
};

// Baut die Projektseite samt Browser-Demo nach docs/, von dort liefert GitHub Pages sie aus.
export default defineConfig({
  root: path("."),
  // Relative Pfade, damit die Seite unter github.io/<repo>/ funktioniert.
  base: "./",
  plugins: [react(), tailwindcss(), linkPreview],
  resolve: { alias: { "@tauri-apps/api/core": path("demo/tauri.ts"), "@tauri-apps/api/event": path("demo/tauri.ts") } },
  build: {
    outDir: path("../docs"),
    emptyOutDir: true,
    // three.js lädt erst nach dem Text und nur, wenn die 3D-Ansicht gebraucht wird.
    chunkSizeWarningLimit: 700,
    rollupOptions: { input: [path("index.html"), path("demo/index.html")] },
  },
  server: { port: 8080, fs: { allow: [path("..")] } },
  preview: { port: 8080 },
});
