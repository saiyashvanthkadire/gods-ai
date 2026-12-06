import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export default defineConfig({
  envDir: workspaceRoot,
  base: './',
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['favicon.svg'],
    manifest: {
      name: 'GodsI AI', short_name: 'GodsI AI', description: 'A caring daily college companion',
      theme_color: '#fff6ec', background_color: '#fff6ec', display: 'standalone',
      start_url: './', scope: './', orientation: 'any',
      icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
    },
    workbox: { navigateFallback: '/index.html', globPatterns: ['**/*.{js,css,html,svg,woff2}'], cleanupOutdatedCaches: true, importScripts: ['/firebase-messaging-sw.js'] }
  })]
});
