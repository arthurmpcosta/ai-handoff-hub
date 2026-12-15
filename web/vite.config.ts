/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Em desenvolvimento, `/api` vai para o servidor do Hub (aihub serve). Para o proxy ser aceito
// (Host/Origin), rode o servidor com AIHUB_ALLOWED_ORIGINS=http://localhost:5173 e
// AIHUB_ALLOWED_HOSTS=127.0.0.1:4317 — ou use apenas `npm run build` + `aihub serve`.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': { target: 'http://127.0.0.1:4317', changeOrigin: false } } },
  build: { outDir: 'dist', sourcemap: false },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
