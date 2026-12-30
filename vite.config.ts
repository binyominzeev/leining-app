import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

export default defineConfig({
  plugins: [react(), {
    name: 'offline-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = ['index.html', 'manifest.webmanifest', 'icons/favicon-32.png',
        'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
        ...Object.keys(bundle).filter((name) =>
        /\.(js|css|svg|ttf|woff2?)$/.test(name))]
      const version = `${assets.join('|')}:${Date.now()}`
      const source = readFileSync('src/service-worker.js', 'utf8')
        .replace("'__SHELL_ASSETS__'", JSON.stringify(assets.map((name) => `/${name}`)))
        .replace("'__SHELL_VERSION__'", JSON.stringify(version))
      this.emitFile({ type: 'asset', fileName: 'service-worker.js', source })
    },
  }],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
