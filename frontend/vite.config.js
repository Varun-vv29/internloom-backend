import { defineConfig } from 'vite';

// In development the app calls /api on its own origin and Vite forwards it to the
// API server, so there is no cross-origin setup to get wrong.
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.VITE_API_PROXY || 'http://localhost:3000', changeOrigin: true },
    },
  },
});
