import config from './firebase-config.js'
import otpUrl from './otp-config.js'
import { mergeNpc, npcPayload } from './npc-web.js?v=lenders1'
import { transactionModel, roomId, roomKeys } from './domain.js?v=lending1'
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
const bankBook = (uid) => path('people', uid, 'private', 'bankAccounts')
const secret = (pid) => path('posts', pid, 'private', 'data')
const room = (pid, key) => group('posts', pid, 'rooms', key || 'party', 'messages')
const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined))
const err = (message, status = 400) => Object.assign(Error(message), { status })
const mailKey = 'erica.login.email'
const link = () => isSignInWithEmailLink(auth, location.href)
const address = (s) => {
  const email = s.trim().toLowerCase()
  if (!/^[a-z0-9._+-]{1,64}@hanyang\.ac\.kr$/.test(email)) throw err('한양대 이메일을 입력해 주세요.')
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
  otp: Boolean(otpUrl) && !link(),
  loginError,
})
let loginError = '',
  current = '',
  starting,
  staff = false
const watched = new Map()
let refreshTimer
let nextNpcSync = 0
function refresh() {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => window.dispatchEvent(new Event('firebase-data')), 70)
}
function stop() {
  for (const w of watched.values()) w.stop()
  watched.clear()
  nextNpcSync = 0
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
      ...(key === 'self' ? [{ includeMetadataChanges: true }] : []),
      (snapshot) => {
        // Do not start member subscriptions from an uncommitted profile.
        if (key === 'self' && snapshot.metadata.hasPendingWrites) return
        w.data = snapshot.docs ? snapshot.docs.map((d) => ({ ...d.data(), id: d.id })) : snapshot.data()
        resolve()
        refresh()
      },
      (error) => {
        if (key.startsWith('room/') && error.code === 'permission-denied') {
          // A leave or a revocation can reach this listener before the post snapshot.
          w.data = []
          w.denied = true
          resolve()
          refresh()
          return
        }
        // A rejected listing subscription must not block account access or trigger a retry loop.
        if ((key.startsWith('posts') || key.startsWith('npc') || key === 'banks') && error.code === 'permission-denied') {
          w.data = []
          w.denied = true
          resolve()
          refresh()
          return
        }
        if (watched.get(key) === w) watched.delete(key)
        reject(error)
      },
    )
  })
  return w.ready
}
const value = (key) => watched.get(key)?.data
function unwatch(key) {
  watched.get(key)?.stop()
  watched.delete(key)
}
onAuthStateChanged(auth, (user) => {
  if (user?.uid !== current) {
    stop()
    refresh()
  }
})
async function otpRequest(body) {
  const url = new URL(otpUrl)
  if (url.protocol !== 'https:' && !(local && url.hostname === '127.0.0.1'))
    throw err('인증 서버 주소를 확인해 주세요.')
  const email = address(body.email)
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: body.action, email, code: body.code, id: body.id }),
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(30000),
  })
  const data = await response.json()
  if (!response.ok) {
    const message = {
      limited: '30초 후 재발급할 수 있어요. 10분에 최대 4회까지 가능해요.',
      invalid: '코드가 틀렸거나 만료됐어요. 5회 틀리면 새 코드를 받아 주세요.',
      delivery: '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.',
    }[data.error]
    throw err(message || '인증 서비스에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
  }
  if (body.action === 'code' && data.sent && data.id && data.remaining > 0)
    return { sent: true, id: data.id, remaining: data.remaining }
  if (body.action === 'login' && data.link && isSignInWithEmailLink(auth, data.link))
    return finish(email, data.link)
  throw err('인증을 완료하지 못했어요. 코드를 다시 받아 주세요.')
}
async function finish(email, url = location.href) {
  await signInWithEmailLink(auth, address(email), url)
  localStorage.removeItem(mailKey)
  loginError = ''
  // Strip the sign-in URL without adding a login entry to the back stack.
  history.replaceState(null, '', location.pathname + '#home')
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
// Let the loader overlap shared screen downloads with the first Firestore
// snapshots. Access control remains in read(), the model and Firestore rules.
export const sessionReady = ready.then(() => Boolean(auth.currentUser))
async function initialize(user) {
  const u = user.uid,
    email = address(user.email || '')
  if (!user.emailVerified) throw err('한양대 이메일 인증을 완료해 주세요.')
  const profile = path('profiles', u),
    prefs = path('people', u)
  await Promise.all([watch('roles', adminRef), watch('self', profile), watch('prefs', prefs)])
  if (current !== u) return false
  staff = value('roles')?.adminEmail === email
  if (value('self')?.verified) return false
  // Existing waiting accounts keep their name, photo and private settings.
  const registered = await runTransaction(db, async (t) => {
    const p = await t.get(profile)
    if (!p.exists()) {
      t.set(profile, { name: '한양인' + u.slice(0, 4), verified: true })
      t.set(prefs, { email, likes: [], blocked: [], seen: 0 })
      return true
    } else if (!p.data().verified) t.update(profile, { verified: true })
    return false
  })
  if (current !== u) return false
  unwatch('self')
  unwatch('prefs')
  await Promise.all([watch('self', profile), watch('prefs', prefs)])
  return registered
}
async function read(action) {
  const user = auth.currentUser
  if (!user) return null
  const u = user.uid
  if (current !== u) {
    stop()
    current = u
    starting = initialize(user)
  }
  let registered
  try {
    registered = await starting
  } catch (e) {
    stop()
    throw e
  }
  if (current !== u) return null
  const me = { ...value('self'), ...value('prefs') }
  const viewRoute = location.hash.slice(1) || 'home'
  const [screen, pid, key] = viewRoute.split('/')
  const state = { registered, viewRoute, users: { [u]: me }, posts: [], messages: [], reports: [], alerts: [] }
  if (!me.verified) {
    for (const k of watched.keys()) if (!['self', 'roles', 'prefs'].includes(k)) unwatch(k)
    throw err('학교 이메일 인증 상태를 확인할 수 없어요. 다시 로그인해 주세요.', 403)
  }
  staff = value('roles')?.adminEmail === user.email
  const posts = group('posts')
  const home = screen === 'home' && (!action || action === 'like') && !watched.has('posts')
  const required = []
  required.push(watch('npcBoard',group('npcBoard')),
    watch('npcTrades',query(group('npcTrades'),where('owner','==',u))))
  if (home) {
    // Render the open feed first. Include the user's own closed rooms and
    // active trades as those snapshots arrive, without reading all history.
    required.push(watch('posts/open', query(posts, where('stage', '==', 'open'))))
  } else {
    required.push(watch('posts', posts), watch('profiles', group('profiles')))
  }
  const banks = screen === 'banks' || (screen === 'new' && pid === 'food') ||
    ['edit', 'detail', 'chat'].includes(screen) || action === 'bankBook'
  const reports = screen === 'reports' || screen === 'admin' || action === 'resolve'
  const admin = staff && screen === 'admin'
  if (banks) required.push(watch('banks', bankBook(u)))
  else unwatch('banks')
  const reportKey = staff && (admin || action === 'resolve') ? 'staffReports' : 'reports'
  for (const k of ['reports', 'staffReports']) if (!reports || k !== reportKey) unwatch(k)
  if (reports) required.push(watch(reportKey, reportKey === 'staffReports'
    ? group('reports') : query(group('reports'), where('from', '==', u))))
  const badges = [
    watch('reads', group('people', u, 'chatReads')),
    watch('clears', group('people', u, 'chatClears')),
    watch('alerts', query(group('alerts'), where('to', '==', u))),
  ]
  if (!home) required.push(...badges)
  else Promise.allSettled(badges)
  await Promise.all(required)
  if (current !== u) return null
  state.postsDenied = watched.get(home ? 'posts/open' : 'posts')?.denied
  if (home && !state.postsDenied) {
    // watch() schedules a refresh for every new snapshot.
    Promise.allSettled(['members', 'offers'].map(field =>
      watch('posts/' + field, query(posts, where(field, 'array-contains', u)))))
  } else if (!home) {
    for (const k of ['posts/open', 'posts/members', 'posts/offers']) unwatch(k)
  }
  if (watched.get('banks')?.denied) me.banksUnavailable = true
  else me.bankBook = value('banks')
  for (const p of value('profiles') || []) {
    if (p.id !== u)
      state.users[p.id] = {
        name: p.name,
        avatar: p.avatar || '',
        verified: p.verified,
        blocked: [],
      }
  }
  const listings = new Map()
  for (const k of home ? ['posts/open', 'posts/members', 'posts/offers'] : ['posts']) {
    for (const p of value(k) || []) {
      if (!listings.has(p.id) || listings.get(p.id).revision < p.revision) listings.set(p.id, p)
    }
  }
  state.posts = structuredClone([...listings.values()]).sort((a, b) => b.created - a.created)
  state.alerts = [...(value('alerts') || [])].sort((a, b) => b.at - a.at)
  state.reports = structuredClone(value(reportKey) || []).sort(
    (a, b) => b.at - a.at,
  )
  const active = new Set()
  me.chatReads = Object.fromEntries((value('reads') || []).map((r) => [r.id, r.at]))
  me.chatClears = Object.fromEntries((value('clears') || []).map(r => [r.id, r.at]))
  state.previews = []
  state.chatUnavailable = []
  for (const p of state.posts) {
    p.paid = {}
    const member = p.members.includes(u)
    if (member && p.id === pid && !p.deleted) {
      const ref = 'secret/' + pid
      active.add(ref)
      await watch(ref, secret(pid))
      Object.assign(p, structuredClone(value(ref) || {}))
    }
    for (const k of value('reads') && value('clears') ? roomKeys(p, u) : []) {
      const id = roomId(p.id, k)
      const open = screen === 'chat' && p.id === pid && (key || '') === k
      // Inactive rooms only need the last read message and newer arrivals.
      const since = Math.max(open ? 0 : me.chatReads[id] || 0, me.chatClears[id] ? me.chatClears[id] + 1 : 0)
      const ref = 'room/' + id + '/' + since
      active.add(ref)
      const messages = room(p.id, k)
      const loading = watch(ref, since ? query(messages, where('at', '>=', since)) : messages)
      if (open) await loading
      else loading.catch(refresh)
      if (watched.get(ref)?.denied) state.chatUnavailable.push(id)
      const rows = value(ref) || []
      for (const m of rows) state.previews.push(m)
      if (open) state.messages = [...rows].sort((a, b) => a.at - b.at)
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
  if (!state.postsDenied && !watched.get('npcBoard')?.denied && !watched.get('npcTrades')?.denied) {
    const slots = value('npcBoard') || []
    if (!local && Date.now() >= nextNpcSync && (slots.length < 26 || slots.some(s => s.post.at <= Date.now()))) {
      nextNpcSync = Date.now() + 30000
      askAi({ task:'npc', action:'sync' }).catch(() => { nextNpcSync = Date.now() + 10000 })
    }
    mergeNpc(state,u,slots,value('npcTrades') || [])
  }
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
  const n = state.alerts.length, count = state.messages.length
  const stock = before?.stockId && state.posts.find(x => x.id === before.stockId)
  const version = stock?.revision
  const created = model(state, storeProof, ['create','listItem'].includes(a) ? b.key : null).change(u, b)
  if (stock && version !== stock.revision) {
    toWrite.update(path('posts', stock.id), {
      slots:stock.slots, slotIndex:stock.slotIndex, revision:stock.revision,
      action:a === 'agree' ? 'reserve' : 'release', actor:u, target:before.id,
    })
  }
  if (state.messages.length > count) {
    const m = state.messages.at(-1)
    toWrite.set(doc(room(m.pid, m.room), m.id), m)
  }
  if (['seen', 'like', 'block'].includes(a)) {
    const field = { seen: 'seen', like: 'likes', block: 'blocked' }[a]
    toWrite.update(path('people', u), { [field]: state.users[u][field] })
  } else if (a === 'bankBook') {
    toWrite.set(bankBook(u), state.users[u].bankBook)
  } else if (a === 'name') {
    const update = { name: state.users[u].name }
    if (b.avatar !== undefined) update.avatar = state.users[u].avatar
    toWrite.update(path('profiles', u), update)
  } else if (a === 'report') {
    const r = state.reports[0]
    toWrite.set(path('reports', r.id), r)
  } else if (a === 'resolve') {
    toWrite.update(path('reports', b.rid), { result: state.reports.find((x) => x.id === b.rid).result })
  } else if (a === 'clearChat') {
    const { pid, room } = b
    const id = roomId(pid, room)
    toWrite.set(path('people', u, 'chatClears', id), { pid, room, at: state.users[u].chatClears[id] })
  } else if (a === 'readChat') {
    const { pid, room: key, mid } = b
    const id = roomId(pid, key)
    toWrite.set(path('people', u, 'chatReads', id), { pid, room: key, mid, at: state.users[u].chatReads[id] })
  } else if (a !== 'chat') {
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
    if (otpUrl && !link()) return otpRequest(body)
    const email = address(body.email)
    await sendSignInLinkToEmail(auth, email, {
      url: new URL('./', location.href).href,
      handleCodeInApp: true,
    })
    localStorage.setItem(mailKey, email)
    return { sent: true }
  }
  if (body?.action === 'login') {
    if (otpUrl && !link()) await otpRequest(body)
    else await finish(body.email)
    body = null
  }
  if (link()) return blank()
  const state = await read(body?.action),
    u = current
  if (!state || !u) return blank()
  let created
  if (body?.pid?.match(/^npc\d\d-/) && !['like','block','report','clearChat'].includes(body.action)) {
    try {
      const { deal } = await askAi(npcPayload(body))
      // The HTTP acknowledgement can arrive before the live snapshot.
      if (deal && current === u) {
        if (body.action === 'book') created = deal.pid
        const w = watched.get('npcTrades')
        const existing = w?.data?.find(d => d.pid === deal.pid)
        if (w && (!existing || existing.post.revision < deal.post.revision))
          w.data = [...w.data.filter(d => d.pid !== deal.pid),deal]
      }
    } catch (e) {
      const message = {
        409:state.posts.some(p=>p.id===body.pid && p.npcLender)
          ? '예약 가능 시간이나 조건이 바뀌었어요. 일정을 다시 확인해 주세요.'
          : '모집이 마감됐거나 조건이 바뀌었어요. 최신 대화를 확인해 주세요.',
        422:'거래에 관한 내용만 보내 주세요. 계좌나 연락처는 제외해 주세요.',
        429:'요청이 많아요. 잠시 후 다시 시도해 주세요.',
        400:'금액과 거래 일정을 확인해 주세요.',
        403:'이 거래에 참여할 수 없어요.',
      }[e.status]
      throw err(message || '거래를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',e.status || 503)
    }
  } else if (body) created = await apply(state, u, body)
  const data = body ? await read() : state
  if (!data || current !== u) return blank()
  return { ...model(data).view(u), backend: 'web', viewRoute: data.viewRoute, justRegistered: data.registered,
    postsDenied: data.postsDenied, chatUnavailable: data.chatUnavailable, created }
}
let pending = Promise.resolve()
const aiUrl = 'https://asia-northeast3-mobileapp-5651a.cloudfunctions.net/ericaAi'
export const aiAvailable = !local
export async function askAi(data) {
  if ((local && data.task !== 'npc') || !auth.currentUser) throw err('학교 계정 로그인 후 이용해 주세요.')
  const token = await auth.currentUser.getIdToken()
  const r = await fetch(local ? '/npc' : aiUrl, {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(28000),
    redirect: 'error',
  })
  if (!r.ok) throw err('요청을 처리하지 못했어요.', r.status)
  return r.json()
}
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
      'auth/invalid-credential': '인증 정보가 일치하지 않아요. 이메일을 확인하고 다시 시도해 주세요.',
      'auth/expired-action-code': '인증 시간이 지났어요. 다시 인증해 주세요.',
      'permission-denied':
        !body || body.action === 'login'
          ? '이메일 인증은 완료됐지만 계정 데이터를 불러올 권한이 없어요. 운영자에게 문의해 주세요.'
          : '요청한 작업을 할 권한이 없어요. 계정과 거래 상태를 확인해 주세요.',
      unavailable: 'Firebase 연결을 확인해 주세요.',
    }[e.code]
    console.warn('Firebase', e.code || e.name)
    throw err(
      message || 'Firebase 요청을 완료하지 못했어요. 설정과 연결을 확인해 주세요.',
      e.code === 'permission-denied' ? (body?.pid ? 409 : 403) : 503,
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
