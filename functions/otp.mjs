import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'

const minute = 60_000
const failure = (status, error) => ({ status, data: { error } })
const invalid = failure(400, 'invalid')
const limited = failure(429, 'limited')

// Only the trusted server may access this collection. No email, IP or code in plaintext.
export function createOtp({ db, key, send, issueLink, now = Date.now }) {
  if (!key || Buffer.byteLength(key) < 32) throw Error('OTP_HMAC_KEY must be at least 32 bytes')
  const hash = (value) => createHmac('sha256', key).update(value).digest('hex')
  const record = (value) => db.collection('_emailOtp').doc(hash(value))
  return async (input, ip) => {
    const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : ''
    if (!/^[a-z0-9._+-]{1,64}@hanyang\.ac\.kr$/.test(email) || !ip) return invalid
    const ref = record('email:' + email)
    if (input.action === 'code') {
      const host = record('ip:' + ip)
      const code = String(randomInt(1_000_000)).padStart(6, '0')
      const id = randomUUID()
      const expires = await db.runTransaction(async (tx) => {
        const [user, source] = await tx.getAll(ref, host)
        const t = now()
        const times = (user.data()?.times || []).filter((x) => x > t - 10 * minute)
        const requests = (source.data()?.times || []).filter((x) => x > t - 60 * minute)
        if (times.length >= 4 || times.at(-1) > t - 30_000 || requests.length >= 30) return false
        const purgeAt = new Date(t + 60 * minute)
        tx.set(host, { times: [...requests, t], purgeAt })
        tx.set(ref, {
          times: [...times, t], purgeAt, id, digest: hash(id + ':' + code),
          expires: t + 3 * minute, attempts: 0,
        })
        return t + 3 * minute
      })
      if (!expires) return limited
      try {
        await send(email, code)
      } catch {
        await db.runTransaction(async (tx) => {
          if ((await tx.get(ref)).data()?.id === id) tx.update(ref, { expires: 0 })
        })
        return failure(503, 'delivery')
      }
      const remaining = expires - now()
      if (remaining <= 0) return failure(503, 'delivery')
      return { status: 200, data: { sent: true, id, remaining } }
    }
    const { id, code } = input
    if (input.action !== 'login' || typeof id !== 'string' || id.length !== 36 ||
        typeof code !== 'string' || !/^\d{6}$/.test(code)) return invalid
    const accepted = await db.runTransaction(async (tx) => {
      const row = (await tx.get(ref)).data()
      if (!row || row.id !== id || row.expires <= now() || row.attempts >= 5) return false
      const match = timingSafeEqual(Buffer.from(row.digest, 'hex'), Buffer.from(hash(id + ':' + code), 'hex'))
      // Return instead of throwing so failed attempts also commit.
      tx.update(ref, match ? { expires: 0 } : { attempts: row.attempts + 1 })
      return match
    })
    if (!accepted) return invalid
    // The browser passes this directly to Firebase Auth, never to the address bar.
    return { status: 200, data: { link: await issueLink(email) } }
  }
}

export function otpHandler(origins, verify, path = '/otp') {
  const allowed = new Set(Array.isArray(origins) ? origins : [origins])
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const origin = req.headers.origin
    res.setHeader('Vary', 'Origin')
    if (req.url !== path || !allowed.has(origin)) return res.writeHead(403).end()
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'POST')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json')
      return res.writeHead(400).end()
    let input
    try {
      if (req.rawBody) {
        // Cloud Functions already consumed the stream.
        if (req.rawBody.length > 1024) return res.writeHead(413).end()
        input = req.body
      } else {
        let body = ''
        for await (const chunk of req) {
          body += chunk
          if (body.length > 1024) return res.writeHead(413).end()
        }
        input = JSON.parse(body)
      }
    } catch {
      return res.writeHead(400).end()
    }
    try {
      const result = await verify(input, req.socket.remoteAddress)
      res.writeHead(result.status).end(JSON.stringify(result.data))
    } catch {
      res.writeHead(503).end(JSON.stringify({ error: 'service' }))
    }
  }
}
