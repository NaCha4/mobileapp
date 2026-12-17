import test from 'node:test'
import assert from 'node:assert/strict'
import { aiHandler } from './functions/ai.mjs'
import { otpHandler } from './functions/otp.mjs'
import { siteUrl, webOrigins } from './functions/web-origins.mjs'

async function preflight(handler, origin) {
  const headers = new Headers()
  const set = (k, v) => headers.set(k, v)
  const res = {
    set, setHeader: set, end() {},
    status(code) { this.code = code; return this },
    writeHead(code) { return this.status(code) },
    sendStatus(code) { this.status(code) },
  }
  await handler({ url: '/', method: 'OPTIONS', headers: { origin }, get: k => k === 'origin' && origin }, res)
  return { code: res.code, allow: headers.get('Access-Control-Allow-Origin'), vary: headers.get('Vary') }
}

test('Email login returns to the canonical site root', () => {
  assert.equal(siteUrl, 'https://ericashare.site/')
})

for (const [name, handler] of [['OTP', otpHandler(webOrigins, assert.fail, '/')], ['AI', aiHandler({})]]) {
  test(name + ' allows the new site and existing Pages origin only', async () => {
    for (const origin of ['https://ericashare.site', 'https://nacha4.github.io']) {
      assert.deepEqual(await preflight(handler, origin), { code: 204, allow: origin, vary: 'Origin' })
    }
    for (const origin of [undefined, 'null', 'http://ericashare.site', 'https://ericashare.site.invalid',
      'http://127.0.0.1:4175', 'http://localhost:4175']) {
      assert.deepEqual(await preflight(handler, origin), { code: 403, allow: null, vary: 'Origin' })
    }
  })
}

test('Standalone OTP still accepts one configured origin', async () => {
  const local = 'http://localhost:3000'
  const handler = otpHandler(local, assert.fail, '/')
  assert.equal((await preflight(handler, local)).code, 204)
  assert.equal((await preflight(handler, 'https://ericashare.site')).code, 403)
})
