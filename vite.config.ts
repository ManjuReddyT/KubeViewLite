
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    // Polyfill process.env for client-side code compatibility
    'process.env': process.env,
    // Polyfill global process object to prevent "ReferenceError: process is not defined"
    'process': {
      env: process.env,
      version: ''
    }
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
