import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    host: true,
    allowedHosts: true,
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**']
    }
  },
  build: {
    // three.js (pulled in by skinview3d) is intentionally large; keep it in a
    // dedicated, cacheable chunk instead of warning about it on every build.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          'three-3d': ['three', 'skinview3d', 'skinview-utils']
        }
      }
    }
  }
});
