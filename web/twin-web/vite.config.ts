import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const gatewayTarget = process.env.PLANTAX_GATEWAY ?? "http://localhost:8080";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      "/api": { target: gatewayTarget, changeOrigin: true },
      "/ws": { target: gatewayTarget, ws: true, changeOrigin: true }
    }
  },
  preview: {
    port: 4174
  },
  build: {
    target: "es2024",
    chunkSizeWarningLimit: 1800
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    restoreMocks: true
  }
});
