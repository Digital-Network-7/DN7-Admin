import { readFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

function readPort(value: string | undefined, defaultPort: number) {
  if (value === undefined) return defaultPort
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) throw new Error('Invalid local port')
  return Number(value)
}

export default defineConfig(({ command, isPreview }) => {
  const port = readPort(process.env.DN7_ADMIN_PORT, 5174)
  const upstream = readPort(process.env.DN7_ADMIN_UPSTREAM_PORT, 18701)
  const authority = 'admin.localhost:' + port
  function strictHost(req: IncomingMessage, res: ServerResponse, next: () => void) {
    if ((req.headers.host ?? req.headers[':authority']) !== authority) {
      res.writeHead(421)
      res.end()
      return
    }
    next()
  }
  const core = {
    plugins: [
      react(),
      {
        name: 'dn7-admin-local-origin',
        configureServer(server: import('vite').ViteDevServer) {
          server.middlewares.use(strictHost)
        },
        configurePreviewServer(server: import('vite').PreviewServer) {
          server.middlewares.use(strictHost)
        },
      },
    ],
    build: { license: { fileName: 'third-party-notices.md' } },
    test: { include: ['src/**/*.test.ts'], environment: 'node' },
  }
  if (command === 'build' || process.env.VITEST) return core
  const dir = process.env.DN7_ADMIN_TLS_DIR ?? '.local/tls'
  const metadata = lstatSync(dir)
  const keyPath = join(dir, 'server.key')
  const key = lstatSync(keyPath)
  if (
    !metadata.isDirectory() ||
    (metadata.mode & 0o077) !== 0 ||
    !key.isFile() ||
    key.nlink !== 1 ||
    (key.mode & 0o077) !== 0
  )
    throw new Error('Expected a private local TLS directory and key')
  const local = {
    host: '127.0.0.1',
    port,
    strictPort: true,
    allowedHosts: ['admin.localhost'],
    cors: false,
    https: { key: readFileSync(keyPath), cert: readFileSync(join(dir, 'server.pem')) },
    proxy: {
      '/admin/v1/': { target: 'http://127.0.0.1:' + upstream, changeOrigin: false, xfwd: false },
    },
    headers: {
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Opener-Policy': 'same-origin',
      ...(isPreview
        ? {
            'Content-Security-Policy':
              "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
          }
        : {}),
    },
  }
  return { ...core, server: local, preview: local }
})
