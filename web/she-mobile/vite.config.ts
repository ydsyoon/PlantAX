import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const gatewayTarget = process.env.PLANTAX_GATEWAY ?? "http://localhost:8080";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["favicon.svg", "icons/*.png"],
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        globIgnores: ["config.js"]
      },
      manifest: {
        id: "/",
        name: "PlantAX SHE 모바일",
        short_name: "PlantAX SHE",
        description: "작업허가·가스측정·LOTO·QR 설비조회 현장 앱",
        lang: "ko",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#0f172a",
        theme_color: "#0f172a",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" }
        ]
      },
      devOptions: {
        enabled: false
      }
    })
  ],
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      "/api": { target: gatewayTarget, changeOrigin: true },
      "/ws": { target: gatewayTarget, ws: true, changeOrigin: true }
    }
  },
  preview: {
    port: 4175
  },
  build: {
    target: "es2024"
  },
  test: {
    restoreMocks: true,
    projects: [
      { extends: true, test: { name: "logic", environment: "node", include: ["src/**/*.test.ts"] } },
      { extends: true, test: { name: "dom", environment: "jsdom", include: ["src/**/*.test.tsx"] } }
    ]
  }
});
