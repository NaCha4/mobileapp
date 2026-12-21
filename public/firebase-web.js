import config from './firebase-config.js'
import otpUrl from './otp-config.js'
import { mergeNpc, npcPayload } from './npc-web.js?v=split1'
import { transactionModel, roomId, roomKeys, paymentOwner } from './domain.js?v=split1'
const {
  initializeApp,
  getAuth,
  connectAuthEmulator,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signInAnonymously,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
  getFirestore,
  connectFirestoreEmulator,
  doc,
  collection,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  startAfter,
  limit,
  documentId,
  onSnapshot,
  writeBatch,
  runTransaction,
  Bytes,
} = await import('./vendor/firebase.js' + new URL(import.meta.url).search)

// Test instances use their own project identity and never send production credentials.
const local = ['127.0.0.1', 'localhost'].includes(location.hostname)
const testing = local && location.port === '4276'
export const development = local && !testing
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
const withdrawal = (uid) => path('people', uid, 'private', 'withdrawal')
const secret = (pid) => path('posts', pid, 'private', 'data')
const cancellation = (pid) => path('posts', pid, 'private', 'cancellation')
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
const browsing = new Map()
const pageSize = 24
export function setBrowse(route, options) {
  if (JSON.stringify(browsing.get(route)) === JSON.stringify(options)) return
  browsing.set(route, options)
  refresh()
}
function refresh() {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => window.dispatchEvent(new Event('firebase-data')), 70)
}
function stop() {
  for (const w of watched.values()) w.stop()
  watched.clear()
  browsing.clear()
  nextNpcSync = 0
  current = ''
  starting = null
  staff = false
}
function watch(key, target, { waitForServer = false } = {}) {
  if (watched.has(key)) return watched.get(key).ready
  const w = {}
  const payment = key.startsWith('secret/')
  watched.set(key, w)
  w.ready = new Promise((resolve, reject) => {
    w.stop = onSnapshot(
      target,
      ...(key === 'self' || payment || waitForServer ? [{ includeMetadataChanges: true }] : []),
      (snapshot) => {
        // Do not start member subscriptions from an uncommitted profile.
        if ((key === 'self' || key.endsWith('/bill')) && snapshot.metadata.hasPendingWrites) return
        // Never reuse cached payments or pre-transaction account data on first load.
        if ((payment || waitForServer) && (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)) return
        waitForServer = false
        w.data = snapshot.docs ? snapshot.docs.map((d) => ({ ...d.data(), id: d.id })) : snapshot.data()
        if (key.startsWith('posts/page/')) w.cursor = snapshot.docs[pageSize - 1]
        resolve()
        refresh()
      },
      (error) => {
        if (payment && error.code === 'permission-denied') {
          // Revocation can arrive before the new membership or stage snapshot.
          w.data = undefined
          w.denied = true
          resolve()
          refresh()
          return
        }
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
async function otpRequest(body, reauthUser) {
  const url = development ? new URL('/otp', location.origin) : new URL(otpUrl)
  if (url.protocol !== 'https:' && !(development && url.origin === location.origin) &&
      !(testing && url.hostname === '127.0.0.1'))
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
    return { sent: true, id: data.id, remaining: data.remaining, ...(development && {hint:data.hint}) }
  if (body.action === 'login' && data.link && isSignInWithEmailLink(auth, data.link)) {
    if (!reauthUser) return finish(email, data.link)
    // Keep the current account and route instead of running the login redirect.
    if (auth.currentUser !== reauthUser || address(reauthUser.email) !== email)
      throw err('인증할 계정이 바뀌었어요. 계정을 다시 확인해 주세요.')
    const credential = EmailAuthProvider.credentialWithLink(email, data.link)
    const result = await reauthenticateWithCredential(reauthUser, credential)
    if (auth.currentUser !== reauthUser || result.user.uid !== reauthUser.uid)
      throw err('인증할 계정이 바뀌었어요. 계정을 다시 확인해 주세요.')
    return requireRecentIdentity(reauthUser)
  }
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
    guest = user.isAnonymous,
    email = guest ? '' : address(user.email || '')
  if (!guest && !user.emailVerified) throw err('한양대 이메일 인증을 완료해 주세요.')
  const profile = path('profiles', u),
    prefs = path('people', u)
  await Promise.all([!guest && watch('roles', adminRef), watch('self', profile), watch('prefs', prefs)])
  if (current !== u) return
  if (value('self')?.verified || value('self')?.guest || value('self')?.deleted) return
  // Existing waiting accounts keep their name, photo and private settings.
  await runTransaction(db, async (t) => {
    const p = await t.get(profile)
    if (!p.exists()) {
      t.set(profile, guest ? { name:'게스트', guest:true, verified:false }
        : { name: '한양인' + u.slice(0, 4), verified: true })
      t.set(prefs, { email, likes: [], blocked: [], seen: 0 })
    } else if (!guest && !p.data().guest && !p.data().verified && !p.data().deleted) t.update(profile, { verified: true })
  })
  if (current !== u) return
  unwatch('self')
  unwatch('prefs')
  // A successful transaction can precede the local snapshot of the new account.
  await Promise.all([
    watch('self', profile, { waitForServer: true }),
    watch('prefs', prefs, { waitForServer: true }),
  ])
}
async function read(body) {
  const action = body?.action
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
  if (me.deleted) return { deletionPending:true }
  const viewRoute = location.hash.slice(1) || 'home'
  const [screen, pid, key] = viewRoute.split('/')
  const state = { viewRoute, users: { [u]: me }, posts: [], messages: [], reports: [], alerts: [] }
  if (user.isAnonymous ? !me.guest || me.verified : !me.verified || me.guest) {
    for (const k of watched.keys()) if (!['self', 'roles', 'prefs'].includes(k)) unwatch(k)
    throw err('계정 유형을 확인할 수 없어요. 다시 로그인해 주세요.', 403)
  }
  staff = !user.isAnonymous && value('roles')?.adminEmail === user.email
  const posts = group('posts')
  const home = screen === 'home' && !action
  const required = []
  required.push(watch('npcBoard',group('npcBoard')),
    watch('npcTrades',query(group('npcTrades'),where('owner','==',u))))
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
  // Membership keeps personal history and unread rooms available on every screen.
  const personal = ['members', 'offers'].map(field =>
    watch('posts/' + field, query(posts, where(field, 'array-contains', u))))
  if (home) Promise.allSettled(personal)
  else required.push(...personal)
  const scope = new Set(['posts/members', 'posts/offers'])
  const listen = (id, target) => {
    scope.add(id)
    return watch(id, target)
  }
  const browse = ['food','rent','search'].includes(screen)
  const profile = ['profile','listings','reviews'].includes(screen) && (pid || u)
  const detail = ['detail','chat','edit'].includes(screen) && pid
  const options = browsing.get(viewRoute) || {}
  // Hourly cutoff keeps old expired listings out without a composite index.
  const since = Math.floor(Date.now() / 3600000) * 3600000
  if (screen === 'home' || (screen === 'new' && pid !== 'food')) {
    required.push(listen('posts/open/' + since, query(posts, where('at', '>', since))))
  }
  const safeId = id => typeof id === 'string' && /^[\w-]{1,256}$/.test(id)
  const realId = id => safeId(id) && !/^npc\d\d(?:-|$)/.test(id)
  const byIds = (name, ids) => {
    const keys = []
    const sorted = [...new Set(ids.filter(realId))].sort()
    for (let i = 0; i < sorted.length; i += 30) {
      const chunk = sorted.slice(i,i+30)
      const id = name + '/ids/' + chunk.join(',')
      keys.push(listen(id,query(name === 'posts' ? posts : group(name),where(documentId(),'in',chunk))))
    }
    return Promise.all(keys)
  }
  const history = id => realId(id) && id !== u
    ? listen('posts/history/'+id,query(posts,where('members','array-contains',id))) : null
  if (profile) required.push(history(profile))
  required.push(byIds('posts',[detail,body?.pid,...(screen === 'likes' ? me.likes : []),
    ...(screen === 'search' ? options.recent || [] : [])]))
  await Promise.all(required)
  if (current !== u) return null
  if (reports || screen === 'alerts') {
    const rows = reports ? value(reportKey) : value('alerts')
    await byIds('posts', (rows || []).map(x => x.pid))
  }
  if (browse) {
    const field = {new:'created',price:'price',time:'at'}[options.sort] || 'created'
    const pages = Math.ceil((options.count || pageSize) / pageSize)
    const cutoff = field === 'at' && options.only ? since : 0
    let cursor
    state.browseIds = []
    for (let i=0; i<pages; i++) {
      const id = 'posts/page/' + field + '/' + cutoff + '/' +
        (cursor ? cursor.id + '/' + cursor.get(field) : 'first')
      await listen(id, query(posts, ...(cutoff ? [where('at','>',cutoff)] : []),
        orderBy(field,field === 'created' ? 'desc' : 'asc'),
        ...(cursor ? [startAfter(cursor)] : []),limit(pageSize + 1)))
      if (current !== u) return null
      const rows = value(id) || []
      state.browseIds.push(...rows.slice(0,pageSize).map(p=>p.id))
      state.hasMorePosts = rows.length > pageSize
      if (!state.hasMorePosts) break
      cursor = watched.get(id).cursor
    }
  }
  if (watched.get('banks')?.denied) me.banksUnavailable = true
  else me.bankBook = value('banks')
  const listings = new Map()
  const collect = () => {
    for (const k of scope) {
      if (!k.startsWith('posts/')) continue
      const rows = value(k) || []
      for (const p of k.startsWith('posts/page/') ? rows.slice(0,pageSize) : rows) {
        if (k.startsWith('posts/open/') && p.stage !== 'open') continue
        if (k.startsWith('posts/history/') && screen === 'detail' && !p.reviews.length) continue
        if (!listings.has(p.id) || listings.get(p.id).revision < p.revision) listings.set(p.id, p)
      }
    }
  }
  collect()
  let focused = listings.get(detail || body?.pid)
  if (focused) {
    const matching = focused.kind === 'rent' && focused.stage === 'open' && !focused.deleted &&
      (screen === 'edit' || (screen === 'detail' && focused.host === u))
    await Promise.all([screen === 'detail' && history(focused.host), byIds('posts',[focused.stockId]),
      matching && listen('posts/open/' + since, query(posts, where('at','>',since)))])
    collect()
    // A participant may have joined while awaiting the related documents.
    focused = listings.get(detail || body?.pid)
  }
  const people = [profile, body?.target]
  if (screen === 'alerts') people.push(...(value('alerts') || []).map(a=>a.from))
  const participants = focused ? [...focused.members, ...(focused.host === u ? focused.offers : [])] : []
  if (screen === 'blocked') people.push(...me.blocked)
  people.push(...participants)
  for (const p of listings.values()) {
    if (screen === 'chats' && roomKeys(p,u).length)
      people.push(...p.members, ...(p.host === u ? p.offers : []))
    if (screen === 'reviews') people.push(...p.reviews.filter(r=>r.to===profile).map(r=>r.from))
    if (screen === 'detail' && p.stockId === pid) people.push(p.host)
  }
  const loadProfiles = async ids => {
    await byIds('profiles',ids.filter(id=>id !== u))
    for (const k of scope) if (k.startsWith('profiles/')) {
      for (const p of value(k) || [])
        state.users[p.id] = { name:p.name, avatar:p.avatar || '', verified:p.verified, guest:p.guest, deleted:p.deleted, blocked:[] }
    }
  }
  await loadProfiles(people)
  if (current !== u) return null
  state.postsDenied = [...scope].some(k => k.startsWith('posts/') && watched.get(k)?.denied)
  // An initial cached "in" snapshot can contain only the previous participants.
  // Render their newly joined peers while the server snapshot catches up.
  for (const id of participants) state.users[id] ??= { name:'한양인', verified:false, blocked:[] }
  state.posts = structuredClone([...listings.values()]).sort((a, b) => b.created - a.created)
  state.alerts = structuredClone(value('alerts') || []).sort((a, b) => b.at - a.at)
  for (const a of state.alerts) if (state.users[a.from]?.deleted) a.text = '삭제된 사용자의 이전 알림이에요.'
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
    if (member && (p.id === pid || p.id === body?.pid) && !p.deleted) {
      const cancelled = p.stage === 'cancel' && p.action === 'cancel'
      const paidRental = p.kind === 'rent' && p.price + p.deposit > 0 && p.stage === 'handoff'
      const needsPayment = paymentOwner(p) === u || paidRental ||
        ['pay','order','delivery','pickup','refund'].includes(p.stage) ||
        (p.stage === 'cancel' && p.action === 'refund')
      if (needsPayment) {
        const ref = 'secret/' + p.id
        if (watched.get(ref)?.denied && watched.get(ref).revision !== p.revision) unwatch(ref)
        active.add(ref)
        const ready = watch(ref, secret(p.id))
        watched.get(ref).revision = p.revision
        await ready
        Object.assign(p, structuredClone(value(ref) || {}))
      }
      if (cancelled) {
        const ref = 'secret/cancellation/' + p.id
        active.add(ref)
        await watch(ref, cancellation(p.id))
        if (value(ref)) p.reason = value(ref).reason
      }
    }
    // Fetch all immutable votes, including read messages, before showing a payable amount.
    const bills = member && p.kind==='food' && p.stage!=='open' && !p.deleted &&
      (p.id===pid || p.id===body?.pid || ['pay','refund'].includes(p.stage))
    for (const k of bills || (value('reads') && value('clears')) ? roomKeys(p, u) : []) {
      const id = roomId(p.id, k)
      const open = screen === 'chat' && p.id === pid && (key || '') === k
      // Inactive rooms only need the last read message and newer arrivals.
      const since = bills ? 0 : Math.max(open ? 0 : me.chatReads[id] || 0, me.chatClears[id] ? me.chatClears[id] + 1 : 0)
      const ref = 'room/' + id + '/' + since + (bills ? '/bill' : '')
      active.add(ref)
      const messages = room(p.id, k)
      const loading = watch(ref, since ? query(messages, where('at', '>=', since)) : messages, {waitForServer:bills})
      if (bills || open || (action === 'clearChat' && body.pid === p.id && body.room === k)) await loading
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
  // A former party member can still be the author of older messages.
  if (screen === 'chat' || screen === 'chats')
    await loadProfiles(state.previews.map(m=>m.from).filter(id=>!state.users[id]))
  for (const k of watched.keys())
    if (/^(posts|profiles)\//.test(k) && !scope.has(k)) unwatch(k)
  for (const [k, w] of watched)
    if (/^(room|secret)\//.test(k) && !active.has(k)) {
      w.stop()
      watched.delete(k)
    }
  state.alerts.sort((a, b) => b.at - a.at)
  if (!state.postsDenied && !watched.get('npcBoard')?.denied && !watched.get('npcTrades')?.denied) {
    const slots = value('npcBoard') || []
    if (!testing && Date.now() >= nextNpcSync && (slots.length < 30 || slots.some(s => s.post.at <= Date.now()))) {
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
    if (before.revision !== b.revision) {
      if (before.npc) {
        const deal = value('npcTrades').find(d => d.pid === pid)
        const listing = state.posts.find(p => p.id === before.listingId)
        if (deal?.reservation && listing?.slots.some(s => s.id === deal.reservation)) {
          toWrite.update(path('npcBoard', before.host), {
            'post.slots': listing.slots.filter(s => s.id !== deal.reservation),
          })
        }
        toWrite.update(path('npcTrades', pid + '_' + u), {
          'post.stage': 'cancel', 'post.revision': before.revision,
        })
      } else {
        toWrite.update(path('posts', pid), {
          stage: before.stage, closedRooms: before.closedRooms, revision: before.revision,
          action: a, actor: u, target: room,
        })
      }
    }
    toWrite.set(path('people', u, 'chatClears', id), { pid, room, at: state.users[u].chatClears[id] })
  } else if (a === 'readChat') {
    const { pid, room: key, mid } = b
    const id = roomId(pid, key)
    toWrite.set(path('people', u, 'chatReads', id), { pid, room: key, mid, at: state.users[u].chatReads[id] })
  } else if (!['chat','proposeSplit','approveSplit','declineSplit'].includes(a)) {
    const p = state.posts.find((x) => x.id === (created || b.pid))
    const [listing, data] = split(p)
    const update = { ...listing, action: a, actor: u, target: b.target || '' }
    if (a === 'review') update.reviewKeys = [...(p.reviewKeys || []), u + ':' + b.target]
    toWrite.set(path('posts', p.id), update)
    if (a === 'cancel' && p.stage === 'cancel') {
      toWrite.set(cancellation(p.id), { reason: data.reason })
    } else if (created || JSON.stringify(prev) !== JSON.stringify(data)) toWrite.set(secret(p.id), data)
  }
  for (const item of state.alerts.slice(0, state.alerts.length - n)) {
    if (++added > 400) throw err('한 번에 알릴 수 있는 인원을 초과했어요.')
    toWrite.set(path('alerts', item.id), clean({ ...item, from: u }))
  }
  await toWrite.commit()
  return created
}
const deletionNotice = '송금·환불, 수령·반납 또는 확정된 예약이 남아 있어요. 내 활동에서 먼저 완료하거나 취소해 주세요.'
const expiredIdentity = '본인 확인 시간이 지났어요. 이메일 인증 코드를 다시 받아 주세요.'
async function deletionSession(user) {
  if (user.isAnonymous) return { uid:user.uid, guest:true }
  const { claims } = await user.getIdTokenResult()
  return { uid:user.uid, email:user.email, verifiedUntil:Number(claims.auth_time) * 1000 + 240000 }
}
async function requireRecentIdentity(user) {
  if (user.isAnonymous) {
    await user.getIdToken(true)
    if (auth.currentUser !== user) throw err('삭제할 계정을 다시 확인해 주세요.')
    return
  }
  const session = await deletionSession(user)
  if (auth.currentUser !== user || !(session.verifiedUntil > Date.now())) throw err(expiredIdentity)
  return session
}

// Never use the paginated feed or cached data to determine what to remove.
async function withdraw(user) {
  const uid = user.uid
  async function list(target) {
    const snap = await getDocs(target)
    if (snap.metadata.fromCache) throw err('인터넷 연결을 확인한 다음 다시 시도해 주세요.')
    return snap.docs
  }
  const [members,offers,trades,clears,reads,alerts] = await Promise.all([
    ...['members','offers'].map(field => list(query(group('posts'),where(field,'array-contains',uid)))),
    list(query(group('npcTrades'),where('owner','==',uid))),
    list(group('people',uid,'chatClears')), list(group('people',uid,'chatReads')),
    list(query(group('alerts'),where('to','==',uid))),
  ])
  const batch = writeBatch(db), ids = []
  for (const row of new Map([...members,...offers].map(d=>[d.id,d])).values()) {
    const p = row.data(), id = row.id, host = p.host === uid
    const finished = ['done','cancel'].includes(p.stage)
    if (p.members.includes(uid) && !finished) {
      if (p.slots?.length || !['open','terms','agree','pay'].includes(p.stage) ||
          (p.stockId && p.stage === 'pay')) throw err(deletionNotice)
      if (p.stage === 'pay') {
        const payment = await getDoc(secret(id))
        if (!payment.exists() || payment.metadata.fromCache || Object.keys(payment.get('paid')).length)
          throw err(deletionNotice)
      }
    }
    const change = { revision:p.revision+1, action:'withdraw', actor:uid }
    if (host) {
      // Omit the body, photos, location and all listing/search fields.
      batch.set(row.ref, { ...change, id, host:uid, kind:p.kind, created:p.created,
        members:p.members, offers:p.offers, reviews:p.reviews, checks:[], closedRooms:p.closedRooms || {},
        title:'삭제된 글', deleted:true, archived:!p.deleted, stage:'cancel' })
    } else if (!p.deleted && !finished) {
      if (p.kind === 'food') {
        batch.update(row.ref,{...change, members:p.members.filter(id=>id!==uid), stage:'open'})
      } else if (p.stage === 'open' || p.members.includes(uid)) {
        batch.update(row.ref,{...change, closedRooms:{...p.closedRooms,[uid]:uid},
          stage:p.stage === 'open' ? 'open' : 'cancel'})
      }
    }
    if (paymentOwner(p) === uid) ids.push(id)
  }
  for (const row of trades) {
    const trade = row.data()
    if (trade.reservation && !['done','cancel'].includes(trade.post.stage)) throw err(deletionNotice)
    batch.set(row.ref,{owner:uid,pid:trade.pid,history:[],post:{stage:'cancel',talked:false}})
  }
  for (const row of [...clears,...reads,...alerts]) batch.delete(row.ref)
  batch.delete(bankBook(uid))
  batch.delete(path('people',uid))
  batch.set(withdrawal(uid),{ids})
  batch.set(path('profiles',uid),{name:'삭제된 사용자',verified:false,deleted:true})
  await requireRecentIdentity(user)
  await batch.commit()
}

// Payment copies need a separate rule lookup for each post. Keep batches
// below the document access limit and make interrupted cleanup replayable.
async function finishWithdrawal(uid) {
  const ref = withdrawal(uid)
  const record = await getDoc(ref)
  if (record.metadata.fromCache) throw err('인터넷 연결을 확인해 주세요.')
  if (!record.exists()) return
  const ids = record.get('ids')
  for (let i=0;i<ids.length;i+=8) {
    const batch = writeBatch(db)
    for (const id of ids.slice(i,i+8)) batch.delete(secret(id))
    await batch.commit()
  }
  const done = writeBatch(db)
  done.delete(ref)
  await done.commit()
}

async function deleteAccount(body) {
  const user = auth.currentUser
  if (!user || user.uid !== body.uid || body.confirm !== '삭제') throw err('삭제할 계정을 다시 확인해 주세요.')
  await requireRecentIdentity(user)
  const profile = await getDoc(path('profiles',user.uid))
  if (profile.metadata.fromCache || !profile.exists()) throw err('계정 정보를 확인할 수 없어요.')
  if (!profile.get('deleted')) {
    const lock = writeBatch(db)
    lock.set(withdrawal(user.uid),{until:Date.now()+120000})
    await lock.commit()
    try {
      await withdraw(user)
    } catch (e) {
      // A lost acknowledgement may mean the commit succeeded. Never erase
      // the cleanup queue when releasing a preflight lock.
      const latest = await getDoc(path('profiles',user.uid))
      if (!latest.get('deleted')) {
        const unlock = writeBatch(db)
        unlock.delete(withdrawal(user.uid))
        await unlock.commit().catch(()=>{})
        throw e
      }
    }
  }
  stop()
  try {
    localStorage.removeItem(mailKey)
    localStorage.removeItem('erica.badge.' + user.uid)
    for (const key of Object.keys(localStorage))
      if (key.startsWith('draft-' + user.uid + '-')) localStorage.removeItem(key)
  } catch {}
  // Auth and Firestore are separate services. Retrying after an interrupted
  // Auth deletion must never recreate the old profile or repeat the writes.
  try {
    await finishWithdrawal(user.uid)
    await user.delete()
  } catch {
    return { ...blank(), deletionPending:true, pendingUid:user.uid }
  }
  return blank()
}

async function perform(body) {
  await ready
  if (['withdrawStatus','withdrawCode','withdrawVerify'].includes(body?.action)) {
    const user = auth.currentUser
    if (!user || user.uid !== body.uid || (!user.emailVerified && !user.isAnonymous))
      throw err('삭제할 계정을 다시 확인해 주세요.')
    if (body.action === 'withdrawStatus') return deletionSession(user)
    if (user.isAnonymous) throw err('게스트 계정에는 이메일이 없어요.')
    const email = address(user.email)
    return otpRequest(body.action === 'withdrawCode' ? {action:'code',email}
      : {action:'login',email,code:body.code,id:body.id}, user)
  }
  if (body?.action === 'deleteAccount') return deleteAccount(body)
  if (body?.action === 'logout') {
    await signOut(auth)
    stop()
    return blank()
  }
  if (body?.action === 'guest') {
    if (link() || (auth.currentUser && !auth.currentUser.isAnonymous))
      throw err('이미 로그인한 계정을 확인해 주세요.')
    await signInAnonymously(auth)
    loginError = ''
    history.replaceState(null, '', location.pathname + '#home')
    window.dispatchEvent(new Event('hashchange'))
    body = null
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
  const state = await read(body),
    u = current
  if (!state || !u) return blank()
  if (state.deletionPending) return { ...blank(), deletionPending:true, pendingUid:u }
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
  return { ...model(data).view(u), backend: 'web', viewRoute: data.viewRoute,
    postsDenied: data.postsDenied, chatUnavailable: data.chatUnavailable, created,
    browseIds:data.browseIds, hasMorePosts:data.hasMorePosts }
}
let pending = Promise.resolve()
const aiUrl = 'https://asia-northeast3-mobileapp-5651a.cloudfunctions.net/ericaAi'
export const aiAvailable = !testing
export async function askAi(data) {
  if ((testing && data.task !== 'npc') || !auth.currentUser) throw err('로그인 후 이용해 주세요.')
  const token = await auth.currentUser.getIdToken()
  const r = await fetch(testing ? '/npc' : development ? '/ai' : aiUrl, {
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
      'auth/operation-not-allowed': body?.action === 'guest' ? '현재 게스트 로그인을 사용할 수 없어요.' : 'Firebase에서 이메일 링크 로그인을 허용해 주세요.',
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
