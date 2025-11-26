import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiBase = env.VITE_API_BASE_URL || process.env.VITE_API_BASE_URL || 'http://localhost:4100';
  const devPort = Number(env.VITE_DEV_PORT || process.env.VITE_DEV_PORT || '5173');

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src')
      }
    },
    define: {
      global: 'globalThis'
    },
    server: {
      host: 'localhost',
      port: devPort,
      strictPort: false, // fall back to a free port if taken
      proxy: {
        '/brand-dna': {
          target: apiBase,
          changeOrigin: true
        }
      }
    }
  };
});
