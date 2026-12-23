import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  assetsInclude: ['**/*.glb'],
  server: { host: true, port: 5173 },
  build: { chunkSizeWarningLimit: 1000 },
});
