import { defineConfig } from 'vite';

export default defineConfig({
  // Relative, so the page works under any path of a static host.
  base: './',
  build: {
    outDir: '../demo-dist',
    emptyOutDir: true,
  },
});
