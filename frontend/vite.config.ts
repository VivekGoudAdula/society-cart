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
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'hosted-accounts',
      apply: (_, env) => env.mode === 'hosted',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { name: 'society-accounts', content: 'required' }, injectTo: 'head' },
      ],
    },
    { name: 'society-rooms', configureServer: attach, configurePreviewServer: attach },
  ],
})
