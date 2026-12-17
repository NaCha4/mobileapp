import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

// Only the local development mode starts the isolated Auth and Firestore project.
if (['sqlite', 'firebase', 'emulator'].includes(process.env.BACKEND)) {
  await import('./legacy-server.mjs')
} else if (!process.env.BACKEND && !process.env.FIRESTORE_EMULATOR_HOST) {
  const { withEmulators } = await import('./tools/emulators.mjs')
  await withEmulators('node server.mjs', 'local')
} else {
  const development = process.env.BACKEND !== 'web'
  const local = development ? (await import('./tools/local-api.mjs')).localApi() : null
  const mime = {
    '.js': 'text/javascript',
    '.jsx': 'text/javascript',
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.jpg': 'image/jpeg',
    '.woff2': 'font/woff2',
  }
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const file = path === '/' ? '/index.html' : path
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    if (local && (path === '/otp' || path === '/ai')) {
      try {
        await local(req, res, server.address().port)
      } catch {
        res.writeHead(500).end()
      }
      return
    }
    try {
      if (
        !['GET', 'HEAD'].includes(req.method) ||
        !/^\/(?:vendor\/|photos\/)?[\w.-]+\.[a-z0-9]+$/.test(file)
      )
        throw Error()
      const bytes = await readFile(new URL('./public' + file, import.meta.url))
      res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream')
      res.setHeader('Cache-Control', file.startsWith('/vendor/') ? 'public,max-age=86400' : 'no-cache')
      if (local && file === '/index.html') {
        const mode = process.env.ERICA_LOCAL_OPENAI_API_KEY ? 'live' : 'example'
        res.end(bytes.toString().replace('<!-- LEGACY -->', '<meta name="local-ai" content="' + mode + '">'))
      } else res.end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  })
  server.listen(Number(process.env.PORT ?? 4175), '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + server.address().port),
  )
}
