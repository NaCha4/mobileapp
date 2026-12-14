import { transactionModel } from './public/domain.js'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { readFile } from 'node:fs/promises'
import { randomUUID as id, randomInt } from 'node:crypto'
import { extname } from 'node:path'
import { backend, connect } from './firebase-store.mjs'
import { otpEmail } from './functions/otp-email.mjs'

const env = process.env,
  demo = env.MODE !== 'live',
  minute = 60000
const db =
  backend === 'sqlite' ? new DatabaseSync(env.DB || (demo ? 'local.sqlite' : 'live.sqlite')) : null
db?.exec(
  'CREATE TABLE IF NOT EXISTS store(k TEXT PRIMARY KEY,v TEXT); CREATE TABLE IF NOT EXISTS proof(k TEXT PRIMARY KEY,v BLOB)',
)
const person = (name, email = '', verified = false) => ({
  name,
  email,
  verified,
  likes: [],
  blocked: [],
  seen: 0,
})
function initial() {
  const users = {},
    posts = []
  if (demo) {
    ;['윤서', '하늘', '민준', '서아', '지호', '다온'].forEach(
      (n, i) => (users[i + 1] = person(n, 'student' + (i + 1) + '@hanyang.ac.kr', true)),
    )
    const rows = [
      [
        '페퍼로니 피자 L',
        'pizza',
        8500,
        2,
        '학생회관 앞',
        27,
        '라지 한 판 같이 나눠요. 따뜻할 때 바로 만나서 수령해요!',
      ],
      [
        '후라이드 치킨 한 마리',
        'chicken',
        10500,
        2,
        '창의인재원',
        46,
        '치킨무와 콜라 포함이에요. 정문 쪽에서 만나요.',
      ],
      [
        '더블 치즈버거 세트',
        'burger',
        7900,
        3,
        '제1공학관',
        62,
        '감자튀김과 콜라 포함 세트로 주문할게요.',
      ],
      ['모둠 초밥 24피스', 'sushi', 12900, 2, '학술정보관', 85, '12피스씩 나눠요.'],
      ['바질 파스타', 'pasta', 9500, 2, '학생회관 앞', 105, '두 개 주문해서 배달비만 나눠요.'],
      ['채소 샐러드', 'salad', 6800, 3, '체육관', 120, '드레싱은 따로 드려요.'],
      [
        'C타입 HDMI 젠더 구해요',
        'Cable',
        2000,
        2,
        '학술정보관',
        160,
        '발표용으로 노트북에 연결할 젠더가 필요해요.',
      ],
      [
        '공학용 계산기 빌려주세요',
        'Calculator',
        3000,
        2,
        '제1공학관',
        230,
        '시험 시간에 쓸 공학용 계산기를 구해요.',
      ],
      [
        '보조배터리 필요해요',
        'BatteryCharging',
        1500,
        2,
        '학생회관 앞',
        270,
        'C타입 케이블도 함께 빌리고 싶어요.',
      ],
      [
        '삼각대 하루 빌려요',
        'Camera',
        5000,
        2,
        '디자인문화관',
        350,
        '스마트폰 거치대 포함이면 좋겠어요.',
      ],
    ]
    rows.forEach(([title, photo, price, cap, place, m, body], i) => {
      const host = String((i % 5) + 2),
        at = Date.now() + m * minute,
        food = i < 6
      posts.push({
        id: id(),
        host,
        title,
        photo,
        price,
        cap,
        place,
        body,
        at,
        end: food ? 0 : at + 180 * minute,
        kind: food ? 'food' : 'rent',
        created: Date.now() - i * minute,
        category: food
          ? ['피자', '치킨', '버거', '일식', '양식', '샐러드'][i]
          : ['전자기기', '학습용품', '전자기기', '기타'][i - 6],
        items: food ? title : '본품',
        subtotal: food ? price * cap - 2000 : 0,
        delivery: food ? 2000 : 0,
        discount: 0,
        deposit: food ? 0 : 10000,
        account: food ? '데모은행 000-0000 (예시)' : '',
        members: i === 2 ? [host, '2'] : [host],
        stage: 'open',
        offers: [],
        paid: {},
        checks: [],
        reviews: [],
        revision: 0,
      })
    })
  }
  return { users, posts, messages: [], alerts: [], reports: [] }
}
if (!demo && (!env.SMTP_URL || !env.MAIL_FROM || !env.ADMIN_EMAIL))
  throw Error('Set SMTP_URL, MAIL_FROM, ADMIN_EMAIL for live mode')
const cloud = await connect(demo, initial)
const cookieName = 'erica_' + backend + '_' + (demo ? 'demo' : 'live')
let state = cloud
  ? await cloud.snapshot()
  : JSON.parse(db.prepare("SELECT v FROM store WHERE k='app'").get()?.v || 'null') || initial()
let pendingProof
async function save() {
  if (cloud) return cloud.save(state, pendingProof)
  db.prepare("INSERT OR REPLACE INTO store VALUES ('app',?)").run(JSON.stringify(state))
}
if (!cloud) await save()
async function run(work) {
  if (!cloud) return work()
  return cloud.serial(async () => {
    const snapshot = await cloud.snapshot()
    state = snapshot
    try {
      return await work()
    } finally {
      pendingProof = null
    }
  })
}
const sessions = new Map(),
  codes = new Map(),
  limits = new Map()
function check(ok, message = '지금은 이 작업을 할 수 없어요.', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
const str = (v, max = 80, required = true) => {
  check(
    typeof v === 'string' && (!required || v.trim()) && v.length <= max,
    '입력 내용을 확인해 주세요.',
  )
  return v.trim()
}
const num = (v, min = 0, max = 10000000) => {
  check(Number.isSafeInteger(v) && v >= min && v <= max, '금액이나 숫자의 범위를 확인해 주세요.')
  return v
}
const admin = (u) =>
  !!u && (demo ? u === '1' : !!env.ADMIN_EMAIL && state.users[u]?.email === env.ADMIN_EMAIL)
function notify(ids, p, text, except) {
  for (const to of new Set(ids))
    if (to && to !== except) state.alerts.unshift({ to, id: id(), pid: p?.id, text, at: Date.now() })
}
const done = (p) => ['done', 'cancel'].includes(p.stage)
const audience = (p) => [...p.members, ...p.offers]
// Keep untouched sample posts useful on later demo days. Never move an actual agreement.
async function reminders() {
  if (cloud) state = structuredClone(state)
  let changed = false
  const now = Date.now()
  for (const [i, p] of state.posts.entries()) {
    if (p.deleted || done(p)) continue
    if (demo && !p.key && !p.revision && p.stage === 'open' && p.at <= now) {
      const minutes =
        { pizza: 27, chicken: 46, burger: 62, sushi: 85, salad: 120, pasta: 105 }[p.photo] ||
        150 + 15 * i
      const duration = p.end - p.at
      p.at = now + minutes * minute
      if (p.end) p.end = p.at + duration
      changed = true
    }
    const returning = p.stage === 'using',
      due = returning ? p.end : p.at
    if (!returning && !['open', 'pay', 'handoff', 'order'].includes(p.stage)) continue
    const key = [p.stage, due, now >= due].join('-')
    if (due - now > 15 * minute || p.reminded === key) continue
    notify(
      p.members,
      p,
      p.title +
        ' · ' +
        (returning
          ? '반납'
          : p.stage === 'open'
            ? '모집 마감'
            : p.stage === 'pay'
              ? '입금 확인'
              : '약속') +
        (now >= due ? ' 시간이 지났어요.' : '까지 15분 이내예요.'),
    )
    p.reminded = key
    changed = true
  }
  if (changed) await save()
}
await run(reminders)
setInterval(
  () => run(reminders).catch((e) => console.error('Reminder failure', e.code || e.status)),
  minute,
).unref()
function model() {
  return transactionModel(state, {
    admin,
    demo,
    id,
    storeProof(pid, data) {
      if (cloud) pendingProof = { id: pid, bytes: Buffer.from(data) }
      else db.prepare('INSERT OR REPLACE INTO proof VALUES (?,?)').run(pid, data)
    },
  })
}
const change = (u, b) => model().change(u, b)
const view = (u) => model().view(u)
async function auth(b, req, res, token) {
  const login = async (u) => {
    sessions.delete(token)
    const key = cloud ? await cloud.signIn(u, state.users[u]) : id()
    if (!cloud) sessions.set(key, { u, until: Date.now() + 86400000 })
    res.setHeader(
      'Set-Cookie',
      cookieName +
        '=' +
        key +
        '; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400' +
        (demo ? '' : '; Secure'),
    )
    return u
  }
  if (b.action === 'logout') {
    sessions.delete(token)
    res.setHeader(
      'Set-Cookie',
      cookieName + '=out; Path=/; HttpOnly; SameSite=Lax' + (demo ? '' : '; Secure'),
    )
    return null
  }
  if (b.action === 'demo') {
    check(demo && ['1', '2', '3', '4', '5', '6'].includes(b.user))
    return login(b.user)
  }
  const email = str(b.email).toLowerCase()
  check(/^[a-z0-9._+-]+@hanyang\.ac\.kr$/.test(email), '한양대 이메일을 입력해 주세요.')
  const last = codes.get(email),
    now = Date.now()
  if (b.action === 'code') {
    const key = req.socket.remoteAddress,
      limit = limits.get(key) || []
    const recent = limit.filter((t) => t > now - 3600000)
    check(recent.length < 30, '요청이 많아요. 잠시 후 다시 시도해 주세요.', 429)
    const times = (last?.times || []).filter((t) => t > now - 600000)
    check(
      times.length < 4 && (!times.length || now - times.at(-1) > 30000),
      '30초 후 재발급할 수 있어요. 10분 동안 최대 4회예요.',
    )
    const code = String(randomInt(100000, 1000000))
    limits.set(key, [...recent, now])
    codes.set(email, { code, times: [...times, now], until: now + 180000, tries: 0 })
    if (!demo) {
      try {
        const mail = (await import('nodemailer')).default
        await mail.createTransport(env.SMTP_URL).sendMail({
          from: env.MAIL_FROM,
          to: email,
          ...otpEmail(code),
        })
      } catch {
        codes.get(email).until = 0
        check(false, '인증 메일을 보내지 못했어요.', 503)
      }
    }
    return { hint: demo ? code : null, until: now + 180000 }
  }
  check(last && last.until > now, '코드가 만료됐어요. 다시 받아 주세요.')
  check(++last.tries <= 5, '입력 횟수를 초과했어요. 재발급해 주세요.')
  check(last.code === b.code, '인증 코드가 일치하지 않아요.')
  last.until = 0
  let u = Object.keys(state.users).find((x) => state.users[x].email === email)
  if (!u || !state.users[u].verified) {
    if (cloud) state = structuredClone(state)
    if (u) state.users[u].verified = true
    else {
      u = id()
      state.users[u] = person('한양인' + Object.keys(state.users).length, email, true)
    }
    await save()
  }
  return login(u)
}
const types = {
  '.js': 'text/javascript',
  '.jsx': 'text/javascript',
  '.woff2': 'font/woff2',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.html': 'text/html; charset=utf-8',
}
const server = createServer(async (req, res) => {
  const send = (data) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(data))
  }
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  try {
    const url = new URL(req.url, 'http://localhost'),
      path = url.pathname
    const token = req.headers.cookie
        ?.split(/;\s*/)
        .find((s) => s.startsWith(cookieName + '='))
        ?.slice(cookieName.length + 1),
      session = sessions.get(token)
    let u = session?.until > Date.now() ? session.u : null
    if (path === '/api' || path.startsWith('/proof/')) {
      res.setHeader('Cache-Control', 'no-store')
      let raw = ''
      if (req.method === 'POST') {
        req.setEncoding('utf8')
        for await (const s of req) {
          raw += s
          check(raw.length < 2200000, '파일이 너무 커요.')
        }
      }
      if (cloud) u = await cloud.session(token)
      const payload = () => ({ ...view(u), backend })
      return await run(async () => {
        if (path !== '/api') {
          const p = state.posts.find((p) => p.id === path.slice(7))
          check(p?.proof && p.members.includes(u), '접근 권한이 없어요.', 403)
          res.setHeader('Content-Type', 'image/jpeg')
          return res.end(
            cloud ? await cloud.proof(p.id) : db.prepare('SELECT v FROM proof WHERE k=?').get(p.id).v,
          )
        }
        if (req.method === 'GET') {
          if (demo && !u && token !== 'out') u = await auth({ action: 'demo', user: '1' }, req, res)
          return send(payload())
        }
        check(
          req.method === 'POST' &&
            req.headers['content-type'] === 'application/json' &&
            (!req.headers.origin || new URL(req.headers.origin).host === req.headers.host),
          '허용되지 않은 요청이에요.',
          403,
        )
        let b
        try {
          b = JSON.parse(raw)
        } catch {
          check(false)
        }
        if (['demo', 'logout', 'code', 'login'].includes(b.action)) {
          u = await auth(b, req, res, token)
          if (b.action === 'code') return send(u)
          return send(payload())
        }
        const original = cloud ? state : structuredClone(state)
        try {
          if (cloud) state = structuredClone(state)
          db?.exec('BEGIN IMMEDIATE')
          const created = change(u, b)
          await save()
          db?.exec('COMMIT')
          return send({ ...payload(), created })
        } catch (e) {
          state = original
          db?.exec('ROLLBACK')
          throw e
        }
      })
    }
    const file = path === '/' ? '/index.html' : path
    check(/^\/(?:vendor\/|photos\/)?[\w.-]+\.[a-z0-9]+$/.test(file), '없음', 404)
    const bytes =
      file === '/bundle.jsx'
        ? (
            await Promise.all(
              ['core', 'login', 'common', 'editor', 'account', 'feed', 'chat', 'banks', 'ai', 'trade', 'ux', 'app', 'lending'].map((name) =>
                readFile(new URL('./public/' + name + '.jsx', import.meta.url), 'utf8'),
              ),
            )
          ).join('\n') + '\nReactDOM.createRoot(document.getElementById("root")).render(<App />)'
        : await readFile(new URL('./public' + file, import.meta.url))
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
    res.setHeader('Cache-Control', file.startsWith('/vendor/') ? 'public,max-age=86400' : 'no-cache')
    res.end(
      file === '/index.html'
        ? bytes.toString().replace('<!-- LEGACY -->', '<script>window.legacyAPI=true</script>')
        : bytes,
    )
  } catch (e) {
    res.statusCode = e.status || (e.code === 'ENOENT' ? 404 : 500)
    if (res.statusCode === 500) console.error('Request failed', e.code || e.name)
    send({ error: e.status ? e.message : '요청을 처리할 수 없어요.' })
  }
})
server.listen(Number(env.PORT ?? 4173), '127.0.0.1', () =>
  console.log('http://127.0.0.1:' + server.address().port),
)
