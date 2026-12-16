import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const target = (process.env.VITE_TARGET || 'web') as 'web' | 'apk'
const versions = JSON.parse(readFileSync('./versions.json', 'utf8'))
const version = versions[target]

export default defineConfig({
  base: target === 'apk' ? './' : '/orbita/',
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_TARGET__: JSON.stringify(target),
  },
  // site: também gera verificar.html (confirmação pelo Google) e anexar.html (link do Claude para anexar arquivo)
  build: target === 'web' ? { rollupOptions: { input: { main: resolve('index.html'), verificar: resolve('verificar.html'), anexar: resolve('anexar.html') } } } : {},
  plugins: [
    react(),
    target === 'web' &&
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png'],
        workbox: { globPatterns: ['**/*.{js,css,html,svg,png}'], navigateFallback: 'index.html', navigateFallbackDenylist: [/verificar/, /anexar/] },
        manifest: {
          name: 'Órbita',
          short_name: 'Órbita',
          description: 'Sua central de apps: finanças, saúde, tarefas e mais — conectada ao Claude.',
          theme_color: '#0b0d17',
          background_color: '#0b0d17',
          display: 'standalone',
          orientation: 'any',
          start_url: '/orbita/',
          scope: '/orbita/',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          ],
        },
      }),
  ].filter(Boolean),
})
