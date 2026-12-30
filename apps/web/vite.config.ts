import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['manifest-icon.svg'],
      manifest: {
        name: 'Christian Society Hub',
        short_name: 'Christian Hub',
        description: 'Daily Bible devotion, sermons, worship, fellowship, library, and private spiritual notebook.',
        theme_color: '#2B5B84',
        background_color: '#FAF9F6',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: 'manifest-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,ico,woff2}'],
        runtimeCaching: [
          {
            // Never cache signed paid PDFs or auth endpoints
            urlPattern: ({ url }) =>
              url.pathname.includes('/auth/') ||
              url.searchParams.has('X-Amz-Signature') ||
              url.pathname.includes('/read-session'),
            handler: 'NetworkOnly',
          },
          {
            // Bundled public-domain Bible JSON updates by version hash (only .json, never SPA HTML routes)
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/bible/') && url.pathname.endsWith('.json'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bible-bundles',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // Cache serene cover artwork locally for offline playback/browsing
            urlPattern: ({ url }) => url.pathname.startsWith('/artwork/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'media-artwork',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
  },
});
