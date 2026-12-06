import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [cloudflare()],
  base: './', // Caminhos relativos: os assets funcionam em qualquer rota servida pelo Worker
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  }
});
