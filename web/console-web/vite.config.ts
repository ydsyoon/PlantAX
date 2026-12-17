import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const gatewayTarget = process.env.PLANTAX_GATEWAY ?? 'http://localhost:8080'

export default defineConfig(({ mode }) => {
  const mockEnabled = mode === 'mock' || process.env.VITE_MOCK === '1'
  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: mockEnabled
        ? undefined
        : {
            '/api': { target: gatewayTarget, changeOrigin: true },
            '/ws': { target: gatewayTarget.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
          },
    },
    preview: {
      port: 4173,
    },
    build: {
      target: 'es2024',
      sourcemap: true,
      chunkSizeWarningLimit: 1500,
    },
    test: {
      environment: 'jsdom',
      globals: false,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      css: false,
    },
  }
})
