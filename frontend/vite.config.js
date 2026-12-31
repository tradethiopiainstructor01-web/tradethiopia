import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import portalGuide from './vite-plugins/portalGuidePlugin.js';


// https://vite.dev/config/
export default defineConfig({
  // portalGuide writes /portal-guide.json: the assistant's always-current map of the portal.
  plugins: [react(), portalGuide()],
  // When this copy was built, shown on the About & updates page.
  define: { 'import.meta.env.VITE_PORTAL_BUILT_AT': JSON.stringify(new Date().toISOString()) },
  // The 3D library keeps its own file, so a portal update does not download it again.
  build: { rollupOptions: { output: { manualChunks: (id) => (/node_modules[\\/]three[\\/]/.test(id) ? 'three' : undefined) } } },
  // ES workers allow code-splitting (the eCommerce workbook worker loads xlsx).
  worker: { format: 'es' },
  resolve: {
    alias: {
      // Ensure that we're correctly aliasing react-tsparticles
      'react-tsparticles': 'react-tsparticles'
    }
  },
  server: {
    host: 'localhost',
    port: 3002,             // Changed to port 3002 to avoid conflicts
    open: true,             // Automatically opens the browser when the server starts (optional)
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://127.0.0.1:5000',
        changeOrigin: true,
        secure: false
      }
    }
  }
});
