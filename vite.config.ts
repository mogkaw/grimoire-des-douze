import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Deux sorties :
//  - mode normal  : interface de l'appli de bureau (dist/), les données sont chargées par Electron ;
//  - mode preview : une seule page HTML autonome (dist-preview/) avec données et images incluses.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'preview' ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === 'preview' ? 'dist-preview' : 'dist',
    assetsInlineLimit: mode === 'preview' ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 20000,
  },
}));
