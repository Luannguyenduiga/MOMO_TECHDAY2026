import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'KHOANDA',
        short_name: 'KHOANDA',
        description: 'KHOANDA',
        theme_color: '#f0eaf8',
        background_color: '#f0eaf8',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        // Android cần PNG 192 + 512 để làm icon màn hình chính; chỉ có SVG thì Chrome tự vẽ chữ "K".
        // PNG xuất từ favicon.svg; bản maskable nền tràn viền để launcher cắt tròn không mất tai koala.
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
})
