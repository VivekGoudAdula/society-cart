import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { rooms } from '../backend/rooms'
import { resolve } from 'node:path'
import type { ViteDevServer, PreviewServer } from 'vite'
function attach(server: ViteDevServer | PreviewServer) {
  server.middlewares.use(
    '/api/room',
    rooms(resolve(server.config.root, '../backend/rounds.sqlite')),
  )
}
const apiOrigin = process.env.SC_API_ORIGIN

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'hosted-accounts',
      apply: (_, env) => env.mode === 'hosted' || Boolean(apiOrigin),
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { name: 'society-accounts', content: 'required' }, injectTo: 'head' },
      ],
    },
    ...(apiOrigin
      ? []
      : [{ name: 'society-rooms', configureServer: attach, configurePreviewServer: attach }]),
  ],
  server: apiOrigin
    ? {
        host: '127.0.0.1',
        port: 5173,
        proxy: {
          '/api': {
            target: apiOrigin,
            changeOrigin: false,
          },
        },
      }
    : undefined,
})
