import config from './firebase-config.js'
import { transactionModel } from './domain.js'
import {
  initializeApp,
  getAuth,
  connectAuthEmulator,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut,
  getFirestore,
  connectFirestoreEmulator,
  doc,
  collection,
  getDocs,
  query,
  where,
  onSnapshot,
  writeBatch,
  runTransaction,
  Bytes,
} from './vendor/firebase.js'

// Test instances use their own project identity and never send production credentials.
const local = location.hostname === '127.0.0.1' && location.port === '4276'
const app = initializeApp(
  local ? { projectId: 'demo-erica-share', apiKey: 'test-api-key', appId: 'demo-web' } : config,
)
const auth = getAuth(app),
  db = getFirestore(app)
if (local) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
const path = (...parts) => doc(db, ...parts)
const group = (...parts) => collection(db, ...parts)
const adminRef = path('settings', 'roles')
const secret = (pid) => path('posts', pid, 'private', 'data')
const room = (pid, key) => group('posts', pid, 'rooms', key || 'party', 'messages')
const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined))
const err = (message, status = 400) => Object.assign(Error(message), { status })
const mailKey = 'erica.login.email'
const link = () => isSignInWithEmailLink(auth, location.href)
const address = (s) => {
  const email = s.trim().toLowerCase()
  if (!/^[a-z0-9._+-]+@hanyang\.ac\.kr$/.test(email)) throw err('한양대 이메일을 입력해 주세요.')
  return email
}
const blank = () => ({
  demo: false,
  backend: 'web',
  u: null,
  me: null,
  users: {},
  posts: [],
  messages: [],
  alerts: [],
  reports: [],
  link: link(),
  loginError,
})
let loginError = '',
  current = '',
  starting,
  staff = false
const watched = new Map()
let refreshTimer
function refresh() {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => window.dispatchEvent(new Event('firebase-data')), 70)
}
function stop() {
  for (const w of watched.values()) w.stop()
  watched.clear()
  current = ''
  starting = null
  staff = false
}
function watch(key, target) {
  if (watched.has(key)) return watched.get(key).ready
  const w = {}
  watched.set(key, w)
  w.ready = new Promise((resolve, reject) => {
    w.stop = onSnapshot(
      target,
      (snapshot) => {
        w.data = snapshot.docs ? snapshot.docs.map((d) => ({ ...d.data(), id: d.id })) : snapshot.data()
        resolve()
        refresh()
      },
      (error) => {
        if (watched.get(key) === w) watched.delete(key)
        reject(error)
      },
    )
  })
  return w.ready
}
const value = (key) => watched.get(key)?.data
onAuthStateChanged(auth, (user) => {
  if (user?.uid !== current) {
    stop()
    refresh()
  }
})
async function finish(email) {
  await signInWithEmailLink(auth, address(email), location.href)
  localStorage.removeItem(mailKey)
  loginError = ''
  history.replaceState(null, '', location.pathname + '#profile')
  window.dispatchEvent(new Event('hashchange'))
}
const ready = (async () => {
  await auth.authStateReady()
  if (link() && localStorage.getItem(mailKey)) {
    try {
      await finish(localStorage.getItem(mailKey))
    } catch {
      loginError = '링크가 만료됐거나 이메일이 달라요. 이메일을 확인하거나 새 링크를 받으세요.'
    }
  }
})()
async function initialize(user) {
  const u = user.uid,
    email = address(user.email || '')
  if (!user.emailVerified) throw err('한양대 이메일 인증을 완료해 주세요.')
  const profile = path('profiles', u),
    prefs = path('people', u)
  await watch('roles', adminRef)
  staff = value('roles')?.adminEmail === email
  await runTransaction(db, async (t) => {
    const p = await t.get(profile)
    if (!p.exists()) {
      t.set(profile, { name: '한양인' + u.slice(0, 4), verified: staff })
      t.set(prefs, { email, likes: [], blocked: [], seen: 0 })
    } else if (staff && !p.data().verified) t.update(profile, { verified: true })
  })
  await Promise.all([watch('self', profile), watch('prefs', prefs)])
}
async function read() {
  const user = auth.currentUser
  if (!user) return null
  const u = user.uid
  if (current !== u) {
    stop()
    current = u
    starting = initialize(user)
  }
  try {
    await starting
  } catch (e) {
    stop()
    throw e
  }
  if (current !== u) return null
  const me = { ...value('self'), ...value('prefs') }
  const state = { users: { [u]: me }, posts: [], messages: [], reports: [], alerts: [] }
  if (!me.verified) {
    if (value('roles')?.adminEmail === user.email) {
      const batch = writeBatch(db)
      batch.update(path('profiles', u), { verified: true })
      await batch.commit()
    }
    return state
  }
  staff = value('roles')?.adminEmail === user.email
  await Promise.all([
    watch('profiles', group('profiles')),
    watch('posts', group('posts')),
    watch('alerts', query(group('alerts'), where('to', '==', u))),
    watch(
      staff ? 'staffReports' : 'reports',
      staff ? group('reports') : query(group('reports'), where('from', '==', u)),
    ),
    staff ? watch('emails', group('people')) : null,
  ])
  if (current !== u) return null
  for (const p of value('profiles') || []) {
    if (p.id !== u)
      state.users[p.id] = {
        name: p.name,
        verified: p.verified,
        blocked: [],
        email: staff ? value('emails')?.find((x) => x.id === p.id)?.email : undefined,
      }
  }
  state.posts = structuredClone(value('posts') || []).sort((a, b) => b.created - a.created)
  state.alerts = [...(value('alerts') || [])].sort((a, b) => b.at - a.at)
  state.reports = structuredClone(value(staff ? 'staffReports' : 'reports') || []).sort(
    (a, b) => b.at - a.at,
  )
  const [screen, pid, key] = location.hash.slice(1).split('/')
  const active = new Set()
  for (const p of state.posts) {
    p.paid = {}
    const member = p.members.includes(u)
    if (member && p.id === pid && !p.deleted) {
      const ref = 'secret/' + pid
      active.add(ref)
      await watch(ref, secret(pid))
      Object.assign(p, structuredClone(value(ref) || {}))
    }
    if (screen === 'chat' && p.id === pid && !p.deleted) {
      const can = p.kind === 'food' ? member : p.offers.includes(key) && (u === p.host || u === key)
      if (can) {
        const ref = 'room/' + pid + '/' + (key || 'party')
        active.add(ref)
        await watch(ref, room(pid, p.kind === 'food' ? '' : key))
        state.messages = [...(value(ref) || [])].sort((a, b) => a.at - b.at)
      }
    }
    if (member && !['done', 'cancel'].includes(p.stage)) {
      const when = p.stage === 'using' ? p.end : p.at
      if (
        when &&
        when <= Date.now() + 900000 &&
        ['open', 'pay', 'handoff', 'order', 'using'].includes(p.stage)
      ) {
        const passed = Date.now() >= when
        state.alerts.push({
          id: 'due-' + p.id,
          pid: p.id,
          to: u,
          at: passed ? when : when - 900000,
          text:
            p.title +
            ' · ' +
            (p.stage === 'using' ? '반납' : '예정') +
            (passed ? ' 시간이 지났어요.' : '까지 15분 이내예요.'),
        })
      }
    }
  }
  for (const [k, w] of watched)
    if (/^(room|secret)\//.test(k) && !active.has(k)) {
      w.stop()
      watched.delete(k)
    }
  state.alerts.sort((a, b) => b.at - a.at)
  return state
}
function model(state, storeProof, creationKey) {
  return transactionModel(state, {
    admin: (id) => staff && id === current,
    storeProof,
    id: creationKey ? () => creationKey : undefined,
  })
}
function split(p) {
  const { account, paid, notice, reason, ...listing } = p
  return [clean(listing), clean({ account, paid, notice, reason })]
}
async function apply(state, u, b) {
  const before = state.posts.find((x) => x.id === b.pid)
  const prev = before && split(structuredClone(before))[1]
  const toWrite = writeBatch(db),
    a = b.action
  let added = 0
  function storeProof(pid, data) {
    const count = Math.ceil(data.length / 500000)
    for (let i = 0; i < count; i++) {
      toWrite.set(path('posts', pid, 'proofs', String(i)), {
        bytes: Bytes.fromUint8Array(data.slice(i * 500000, (i + 1) * 500000)),
        count,
      })
    }
  }
  const n = state.alerts.length
  const created = model(state, storeProof, a === 'create' ? b.key : null).change(u, b)
  if (['seen', 'like', 'block'].includes(a)) {
    const field = { seen: 'seen', like: 'likes', block: 'blocked' }[a]
    toWrite.update(path('people', u), { [field]: state.users[u][field] })
  } else if (a === 'name') toWrite.update(path('profiles', u), { name: state.users[u].name })
  else if (a === 'verifyCampus') toWrite.update(path('profiles', b.target), { verified: b.allow })
  else if (a === 'report') {
    const r = state.reports[0]
    toWrite.set(path('reports', r.id), r)
  } else if (a === 'resolve') {
    toWrite.update(path('reports', b.rid), { result: state.reports.find((x) => x.id === b.rid).result })
  } else if (a === 'chat') {
    const m = state.messages.at(-1)
    toWrite.set(doc(room(m.pid, m.room), m.id), m)
  } else {
    const p = state.posts.find((x) => x.id === (created || b.pid))
    const [listing, data] = split(p)
    const update = { ...listing, action: a, actor: u, target: b.target || '' }
    if (a === 'review') update.reviewKeys = [...(p.reviewKeys || []), u + ':' + b.target]
    toWrite.set(path('posts', p.id), update)
    if (created || JSON.stringify(prev) !== JSON.stringify(data)) toWrite.set(secret(p.id), data)
  }
  for (const item of state.alerts.slice(0, state.alerts.length - n)) {
    if (++added > 400) throw err('한 번에 알릴 수 있는 인원을 초과했어요.')
    toWrite.set(path('alerts', item.id), clean({ ...item, from: u }))
  }
  await toWrite.commit()
  return created
}
async function perform(body) {
  await ready
  if (body?.action === 'logout') {
    await signOut(auth)
    stop()
    return blank()
  }
  if (body?.action === 'code') {
    const email = address(body.email)
    await sendSignInLinkToEmail(auth, email, {
      url: new URL('./', location.href).href,
      handleCodeInApp: true,
    })
    localStorage.setItem(mailKey, email)
    return { sent: true }
  }
  if (body?.action === 'login') {
    await finish(body.email)
    body = null
  }
  if (link()) return blank()
  const state = await read(),
    u = current
  if (!state || !u) return blank()
  const created = body ? await apply(state, u, body) : undefined
  const data = body ? await read() : state
  if (!data || current !== u) return blank()
  return { ...model(data).view(u), backend: 'web', created }
}
let pending = Promise.resolve()
export function request(body) {
  const next = pending.then(() => perform(body))
  pending = next.catch(() => {})
  return next.catch((e) => {
    if (e.status) throw e
    const message = {
      'auth/configuration-not-found':
        'Firebase 콘솔에서 Authentication을 시작하고 이메일 링크 로그인을 켜 주세요.',
      'auth/operation-not-allowed': 'Firebase에서 이메일 링크 로그인을 허용해 주세요.',
      'auth/unauthorized-continue-uri':
        'Firebase 승인 도메인에 ' + location.hostname + '을 추가해 주세요.',
      'auth/too-many-requests': '요청이 많아요. 잠시 후 다시 시도해 주세요.',
      'auth/invalid-action-code': '만료되었거나 이미 사용한 링크예요.',
      'permission-denied':
        '권한이 없거나 거래가 변경됐어요. Firestore 규칙과 인증 상태를 확인해 주세요.',
      unavailable: 'Firebase 연결을 확인해 주세요.',
    }[e.code]
    console.warn('Firebase', e.code || e.name)
    throw err(
      message || 'Firebase 요청을 완료하지 못했어요. 설정과 연결을 확인해 주세요.',
      e.code === 'permission-denied' ? 409 : 503,
    )
  })
}
export async function proof(pid) {
  const rows = (await getDocs(group('posts', pid, 'proofs'))).docs
  if (!rows.length || rows.length !== rows[0].get('count')) throw err('주문 사진을 불러올 수 없어요.')
  return URL.createObjectURL(
    new Blob(
      rows.map((row) => row.get('bytes').toUint8Array()),
      { type: 'image/jpeg' },
    ),
  )
}
