import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { isDeepStrictEqual } from 'node:util'
import { createHash } from 'node:crypto'

const env = process.env
const secret = env.GOOGLE_APPLICATION_CREDENTIALS || '.secrets/firebase-admin.json'
const emulator = env.BACKEND === 'emulator'
export const backend = env.BACKEND || (existsSync(secret) ? 'firebase' : 'sqlite')
if (!['sqlite', 'firebase', 'emulator'].includes(backend)) throw Error('Invalid BACKEND')
const collections = ['users', 'posts', 'messages', 'alerts', 'reports']
const hash = (value) => createHash('sha256').update(value).digest('hex')
const fail = (message, status = 503) => Object.assign(Error(message), { status })
const order = { posts: 'created', messages: 'at', reports: 'at', alerts: 'at' }
const byId = (state, key) =>
  key === 'users' ? state.users : Object.fromEntries(state[key].map((x) => [x.id, x]))

export async function connect(demo, initial) {
  if (backend === 'sqlite') return null
  // Never allow a production app to trust tokens issued by a development emulator.
  if (emulator) {
    if (!demo) throw Error('Emulators require demo mode')
    for (const key of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) {
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(env[key])) throw Error('Missing local ' + key)
    }
  } else if (env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST)
    throw Error('Unset emulator variables for Firebase')
  const { default: config } = await import('./public/firebase-config.js')
  const projectId = emulator ? 'demo-erica-share' : config.projectId
  const opts = { projectId }
  if (!emulator) {
    const key = JSON.parse(await readFile(secret, 'utf8'))
    if (key.project_id !== projectId || !config.apiKey)
      throw Error('Firebase project and web configuration do not match')
    opts.credential = cert(key)
  }
  const app = initializeApp(opts)
  const auth = getAuth(app)
  const db = getFirestore(app)
  db.settings({ ignoreUndefinedProperties: true })
  const scope = demo ? 'demo' : 'live'
  const root = db.collection('ericaShare').doc(scope)
  const endpoint = emulator
    ? 'http://' + env.FIREBASE_AUTH_EMULATOR_HOST + '/identitytoolkit.googleapis.com'
    : 'https://identitytoolkit.googleapis.com'
  const uidFor = (u) => 'erica-' + scope + '-' + u
  async function signIn(u, profile) {
    const uid = uidFor(u)
    try {
      const user = { displayName: profile.name }
      if (!demo) Object.assign(user, { email: profile.email, emailVerified: true })
      try {
        const record = await auth.getUser(uid)
        if (record.disabled) throw fail('사용이 중지된 계정이에요.', 403)
        if (record.displayName !== profile.name || (!demo && record.email !== profile.email))
          await auth.updateUser(uid, user)
      } catch (e) {
        if (e.code !== 'auth/user-not-found') throw e
        try {
          await auth.createUser({ uid, ...user })
        } catch (err) {
          if (err.code !== 'auth/uid-already-exists') throw err
        }
      }
      const token = await auth.createCustomToken(uid, { ericaScope: scope })
      const r = await fetch(
        endpoint +
          '/v1/accounts:signInWithCustomToken?key=' +
          (emulator ? 'fake-api-key' : encodeURIComponent(config.apiKey)),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, returnSecureToken: true }),
          signal: AbortSignal.timeout(12000),
        },
      )
      if (!r.ok) throw fail('Firebase Authentication 설정을 확인해 주세요.')
      const { idToken } = await r.json()
      return await auth.createSessionCookie(idToken, { expiresIn: 86400000 })
    } catch (e) {
      if (e.status) throw e
      console.error('Firebase Auth:', e.code || 'unavailable')
      throw fail('Firebase 인증에 실패했어요. Authentication 활성화와 서버 권한을 확인해 주세요.')
    }
  }
  async function session(token) {
    if (!token || token === 'out') return null
    try {
      const verified = await auth.verifySessionCookie(token)
      if (verified.ericaScope !== scope || !verified.uid.startsWith(uidFor(''))) return null
      return verified.uid.slice(uidFor('').length)
    } catch (e) {
      if (
        [
          'auth/session-cookie-expired',
          'auth/argument-error',
          'auth/invalid-session-cookie',
          'auth/invalid-argument',
        ].includes(e.code)
      )
        return null
      throw fail('Firebase 로그인 상태를 확인할 수 없어요.')
    }
  }
  // Store only changed records. The revision document serializes competing writes across processes.
  let revision = -1,
    cache,
    stale = true
  async function snapshot() {
    if (cache && !stale) return cache
    const data = await db.runTransaction(async (tx) => {
      const meta = await tx.get(root)
      if (!meta.exists) {
        const state = initial()
        for (const k of collections)
          for (const [id, value] of Object.entries(byId(state, k)))
            tx.create(root.collection(k).doc(id), value)
        tx.create(root, { revision: 0 })
        return { state, version: 0 }
      }
      const state = {}
      for (const k of collections) {
        const rows = (await tx.get(root.collection(k))).docs
        state[k] =
          k === 'users'
            ? Object.fromEntries(rows.map((doc) => [doc.id, doc.data()]))
            : rows
                .map((doc) => doc.data())
                .sort((a, b) => (a[order[k]] - b[order[k]]) * (k === 'messages' ? 1 : -1))
      }
      return { state, version: meta.get('revision') }
    })
    revision = data.version
    cache = data.state
    stale = false
    return cache
  }
  await snapshot()
  root.onSnapshot(
    (doc) => {
      if (!doc.exists || doc.get('revision') !== revision) stale = true
    },
    (err) => {
      stale = true
      console.error('Firebase listener:', err.code)
    },
  )
  async function save(next, proof) {
    const batch = db.batch()
    let writes = 0
    for (const k of collections) {
      const prev = byId(cache, k)
      for (const [id, record] of Object.entries(byId(next, k))) {
        if (!isDeepStrictEqual(prev[id], record)) {
          batch.set(root.collection(k).doc(id), record)
          writes++
        }
      }
    }
    if (!writes && !proof) return
    if (proof) {
      const ref = root.collection('proofs').doc(proof.id)
      const size = 500000,
        count = Math.ceil(proof.bytes.length / size)
      batch.create(ref, { count, sha256: hash(proof.bytes) })
      for (let n = 0; n < count; n++)
        batch.create(ref.collection('chunks').doc(String(n)), {
          bytes: proof.bytes.subarray(n * size, (n + 1) * size),
        })
    }
    const meta = await root.get()
    if (!meta.exists || meta.get('revision') !== revision) {
      stale = true
      throw fail('거래 상태가 바뀌었어요. 다시 확인해 주세요.', 409)
    }
    batch.update(root, { revision: revision + 1 }, { lastUpdateTime: meta.updateTime })
    try {
      await batch.commit()
    } catch (e) {
      stale = true
      if (e.code === 9 || e.code === 10)
        throw fail('다른 사용자가 먼저 변경했어요. 다시 확인해 주세요.', 409)
      throw e
    }
    revision++
    cache = next
  }
  async function proof(id) {
    const ref = root.collection('proofs').doc(id),
      info = (await ref.get()).data()
    if (!info) throw fail('주문 증빙을 찾지 못했어요.', 404)
    const chunks = await db.getAll(
      ...Array.from({ length: info.count }, (_, n) => ref.collection('chunks').doc(String(n))),
    )
    const bytes = Buffer.concat(chunks.map((doc) => doc.get('bytes')))
    if (hash(bytes) !== info.sha256) throw fail('주문 증빙을 읽지 못했어요.')
    return bytes
  }
  let queue = Promise.resolve()
  function serial(work) {
    const job = queue.then(work)
    queue = job.catch(() => {})
    return job
  }
  return { signIn, session, serial, snapshot, save, proof }
}
