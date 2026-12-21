import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { otpEmail } from './functions/otp-email.mjs'

test('인증 메일의 HTML과 일반 텍스트 모두 앞자리 0과 만료 안내를 유지한다', () => {
  const { subject, html, text } = otpEmail('012345')
  assert.equal(subject, '에리카쉐어 인증 코드')
  for (const body of [html, text]) {
    assert.equal(body.split('012345').length, 2)
    assert.match(body, /3분/)
    assert.match(body, /누구에게도 알려주지 마세요/)
    assert.match(body, /요청한 적이 없다면/)
  }
  assert.throws(() => otpEmail('<b>123</b>'), /Invalid OTP format/)
})

let server, url
async function start() {
  server = spawn(process.execPath, ['server.mjs'], {
    env: {
      ...process.env,
      MODE: 'demo',
      BACKEND: process.env.BACKEND === 'emulator' ? 'emulator' : 'sqlite',
      PORT: 0,
      DB: ':memory:',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  url = String(
    (
      await Promise.race([
        once(server.stdout, 'data'),
        once(server, 'exit').then(() => {
          throw Error('Server startup failed')
        }),
      ])
    )[0],
  ).trim()
}
before(start)
after(() => server.kill())
function client() {
  let cookie = ''
  const call = async (action, body = {}, status = 200) => {
    const res = await fetch(url + '/api', {
      headers: { cookie, 'content-type': 'application/json' },
      method: action ? 'POST' : 'GET',
      body: action ? JSON.stringify({ ...body, action }) : undefined,
    })
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
    const out = await res.json()
    assert.equal(res.status, status, action + ' ' + out.error)
    return out
  }
  call.proof = async (pid) => fetch(url + '/proof/' + pid, { headers: { cookie } })
  return call
}
const a = client(),
  b = client(),
  c = client()
async function login() {
  for (const [i, who] of [a, b, c].entries()) await who('demo', { user: String(i + 1) })
}
const data = {
  kind: 'food',
  title: '피자',
  body: '',
  category: '피자',
  place: '정문',
  at: Date.now() + 3600000,
  end: Date.now() + 7200000,
  items: '한 판',
  cap: 2,
  subtotal: 15000,
  delivery: 2000,
  discount: 1000,
  total: 16000,
  account: 'demo',
  key: 'pizza',
  price: 1000,
  deposit: 5000,
}
test('내 계좌만 관리하고 대표 변경·삭제 후에도 기존 입금 계좌 유지', async () => {
  const owner = client(), other = client()
  await owner('demo', { user: '4' })
  await other('demo', { user: '5' })
  const item = { bank: '예시은행', number: '000-111-222', holder: '한양인', memo: '비공개 메모' }
  const save = { ...item, operation: 'save', index: -1, bookRevision: 0 }
  await owner('bankBook', { ...save, number: '------' }, 400)
  const first = (await owner('bankBook', save)).me.bankBook
  assert.deepEqual(first.entries, [item])
  await owner('bankBook', { ...save, bookRevision: 1, number: '000111222' }, 400)
  await owner('bankBook', { ...save, number: '999999' }, 409)
  const next = await owner('bankBook', { ...save, bookRevision: 1, number: '999999', primary: true })
  assert.equal(next.me.bankBook.entries[0].number, '999999')
  const account = '예시은행 999999 (예금주 한양인)'
  const { created } = await owner('create', { ...data, account, key: 'bank-test' })
  const change = await owner('bankBook', { operation: 'primary', index: 1, bookRevision: 2 })
  assert.equal(change.me.bankBook.entries[0].number, item.number)
  await owner('bankBook', { operation: 'remove', index: 1, bookRevision: 3 })
  const empty = await owner('bankBook', { operation: 'remove', index: 0, bookRevision: 4 })
  assert.deepEqual(empty.me.bankBook.entries, [])
  assert.equal(empty.posts.find((x) => x.id === created).account, account)
  const outside = await other()
  assert.equal(outside.users['4'].bankBook, undefined)
  assert.equal(outside.posts.find((x) => x.id === created).account, null)
})
async function transaction(info) {
  const { created: pid } = await a('create', info)
  return async (who, act, fields = {}, code = 200) => {
    const p = (await who()).posts.find((x) => x.id === pid)
    if (!act) return p
    const result = await who(act, { pid, revision: p.revision, ...fields }, code)
    return result.posts?.find((x) => x.id === pid)
  }
}
test('학교 메일과 코드 검증, 재발송 제한, 비로그인 차단', async () => {
  const user = client(),
    email = 'test@hanyang.ac.kr'
  await user('code', { email: 'x@gmail.com' }, 400)
  const { hint } = await user('code', { email })
  await user('code', { email }, 400)
  await user('login', { email, code: '000000' }, 400)
  const member = await user('login', { email, code: hint })
  assert.equal(member.me.email, email)
  assert.equal(member.me.verified, true)
  assert.equal(member.admin, false)
  await user('login', { email, code: hint }, 400)
  await user('logout')
  await user('create', data, 401)
})
test('반띵 모집 중과 재모집 시 참여자에게 입금 계좌를 반환하지 않는다', async () => {
  await login()
  const step = await transaction({ ...data, key:'private-party', cap:3 })
  assert.equal((await step(b, 'join')).account, null)
  assert.equal((await step(a)).account, 'demo')
  assert.equal((await step(c, 'join')).account, 'demo')
  await step(c, 'leave')
  assert.equal((await step(b)).account, null)
  assert.equal((await step(c)).account, null)
})
test('마감 동시 참여, 입금 검증, 증빙 접근 제한, 주문과 수령, 후기', async () => {
  await login()
  await a('create', { ...data, total: 1 }, 400)
  const step = await transaction(data)
  assert.equal((await step(c)).account, null)
  const p = await step(a)
  const pair = await Promise.allSettled([b, c].map((who) => who('join', { pid: p.id, revision: 0 })))
  assert.equal(pair.filter((r) => r.status === 'fulfilled').length, 1)
  const [guest, other] = pair[0].status === 'fulfilled' ? [b, c] : [c, b]
  const target = (await guest()).u
  assert.equal((await step(guest)).account, 'demo')
  await step(a, 'order', {}, 400)
  await step(guest, 'sent', { amount: 2 }, 400)
  await step(guest, 'sent', { amount: 8000 })
  await step(a, 'reject', { target })
  await step(guest, 'sent', { amount: 8000 })
  assert.equal((await step(a, 'received', { target })).stage, 'order')
  await step(a, 'order', { actual: 500 }, 400)
  const image = Buffer.concat(Array(9).fill(readFileSync('public/photos/pizza.jpg')))
  await step(a, 'order', {
    actual: 16000,
    image: 'data:image/jpeg;base64,' + image.toString('base64'),
  })
  assert.equal((await fetch(url + '/proof/' + p.id)).status, 403)
  assert.equal((await other.proof(p.id)).status, 403)
  assert.deepEqual(Buffer.from(await (await guest.proof(p.id)).arrayBuffer()), image)
  assert.equal((await step(other)).proof, null)
  await step(a, 'pickup', { notice: '정문' })
  await step(guest, 'confirm')
  assert.equal((await step(a, 'confirm')).stage, 'done')
  await step(a, 'review', { target, stars: 5, text: '감사합니다.' })
  await step(a, 'review', { target, stars: 5, text: '중복' }, 400)
})
test('파티원 또는 대여 상대가 대화를 삭제하면 양쪽 거래가 종료된다', async () => {
  await login()
  for (const kind of ['food','rent']) {
    const step = await transaction({...data,kind,key:'exit-'+kind})
    await step(b,'join')
    if (kind === 'rent') await step(a,'choose',{target:'2'})
    const { id:pid } = await step(a)
    const room = kind === 'food' ? '' : '2'
    const before = (await b()).chats.find(x=>x.pid===pid)
    await step(b,'clearChat',{room,at:before.at})
    const peer = await a()
    assert.equal(peer.posts.find(x=>x.id===pid).stage,'cancel')
    assert.equal(peer.chats.find(x=>x.pid===pid).exitedBy,'2')
    assert.ok(peer.alerts.some(x=>x.pid===pid && x.text.includes('나갔어요')))
    assert.equal((await b()).chats.find(x=>x.pid===pid).last,undefined)
    await step(a,'chat',{room,text:'종료 후'},400)
    await step(a,'clearChat',{room,at:before.at})
    assert.equal((await step(a)).revision,before.revision+1)
  }
})
test('대여 문의별 비공개 채팅, 조건 재합의, 송금, 전달, 반납, 보증금', async () => {
  await login()
  const step = await transaction({ ...data, key: 'rent', kind: 'rent', category: '기타' })
  await step(b, 'join')
  await step(c, 'join')
  await step(b, 'chat', { text: '비공개' })
  const pid = (await step(a)).id
  const other = await c()
  assert.ok(other.messages.filter((m) => m.pid === pid).every((m) => m.room === '3' && m.event === 'join'))
  assert.equal(other.chats.filter((x) => x.pid === pid).length, 1)
  const rooms = (await a()).chats.filter((x) => x.pid === pid)
  assert.equal(rooms.length, 2)
  const first = rooms.find((x) => x.room === '2')
  assert.equal(first.last.text, '비공개')
  assert.equal(first.unread, 1)
  await step(c, 'readChat', { room: '2', mid: first.last.id }, 400)
  await step(a, 'readChat', { room: '2', mid: first.last.id })
  assert.equal((await a()).chats.find((x) => x.id === first.id).unread, 0)
  const clear = { room: '2', at: first.at }
  await step(c, 'clearChat', clear, 400)
  await step(a, 'clearChat', { ...clear, at: first.at + 600000 }, 409)
  await step(b, 'chat', { text: '확인창을 연 뒤에 온 메시지' })
  await step(a, 'clearChat', clear, 409)
  const later = await a()
  const updated = later.chats.find(x => x.id === first.id)
  assert.equal(updated.unread, 1)
  assert.equal(updated.last.text, '확인창을 연 뒤에 온 메시지')
  assert.ok(later.messages.some(m => m.id === first.last.id))
  assert.ok(later.messages.some(m => m.pid === pid && m.room === '3'))
  assert.ok((await b()).messages.some(m => m.id === first.last.id))
  const third = later.chats.find(x => x.pid === pid && x.room === '3')
  await step(a, 'clearChat', { room: '3', at: third.at })
  const cleared = (await a()).chats.find(x => x.id === third.id)
  assert.equal(cleared.unread, 0)
  assert.equal(cleared.last, undefined)
  assert.equal(cleared.closed, true)
  assert.equal((await step(c)).inactive, true)
  await step(a, 'choose', { target: '3' }, 400)
  await step(c, 'chat', { text: '종료 후' }, 400)
  await step(a, 'choose', { target: '2' })
  assert.equal((await c()).chats.find((x) => x.pid === pid).closed, true)
  await step(c, 'chat', { text: '선택되지 않은 문의' }, 400)
  await step(a, 'chat', { room: '3', text: '종료된 문의' }, 400)
  await step(b, 'terms', { account: 'test' })
  assert.equal((await step(a)).account, null)
  assert.equal((await step(b)).account, 'test')
  await step(a, 'terms', { price: 1500 })
  await step(a, 'agree', {}, 400)
  assert.equal((await step(b, 'agree')).stage, 'pay')
  await step(a, 'sent', { amount: 6500 })
  assert.equal((await step(b)).paid['1'], 'sent')
  await step(b, 'received', { target: '1' })
  await step(a, 'confirm')
  await step(b, 'confirm')
  await step(a, 'return')
  await step(a, 'confirm')
  await step(b, 'confirm')
  await step(b, 'deposit', { amount: 5000 })
  assert.equal((await step(a, 'returned')).stage, 'done')
  await step(b, 'chat', { text: '종료 후' }, 400)
  assert.equal((await b()).chats.find((x) => x.id === first.id).closed, true)
  // The restart test verifies this specific room, not the earlier rejected clear.
  const completed = (await a()).chats.find(x => x.id === first.id)
  await step(a, 'clearChat', { room: completed.room, at: completed.at })
  assert.ok(!(await a()).messages.some(m => m.id === first.last.id))
  assert.ok((await b()).messages.some(m => m.id === first.last.id))
})
test('취소 후 양쪽의 환불 확인, 신고 처리 및 권한', async () => {
  await login()
  const step = await transaction({ ...data, key: 'refund' })
  await step(b, 'join')
  await step(b, 'sent', { amount: 8000 })
  assert.equal((await step(a, 'cancel', { reason: '품절' })).stage, 'refund')
  await step(b, 'refund', { amount: 500 }, 400)
  await step(a, 'refund', { amount: 8000 })
  assert.equal((await step(b, 'refund', { amount: 8000 })).stage, 'cancel')
  await step(b, 'report', { reason: '검토 요청' })
  const { id: rid } = (await a()).reports[0]
  await b('resolve', { rid, result: '검토 완료' }, 400)
  await a('resolve', { rid, result: '검토 완료' })
  assert.equal((await b()).reports[0].result, '검토 완료')
})

test(
  'Firebase 재시작 후 세션·데이터 유지 및 비인증 직접 접근 차단',
  { skip: process.env.BACKEND !== 'emulator' },
  async () => {
    await login()
    const initial = await a()
    assert.equal(initial.backend, 'emulator')
    const pizza = initial.posts.find(
      (x) => x.kind === 'food' && x.title === '피자' && x.stage === 'done',
    )
    assert.equal(pizza.reviews.length, 1)
    await a('like', { pid: pizza.id })
    const host = process.env.FIRESTORE_EMULATOR_HOST
    assert.match(host, /^(localhost|127\.0\.0\.1):\d+$/)
    const url =
      'http://' + host + '/v1/projects/demo-erica-share/databases/(default)/documents/ericaShare/demo'
    for (const suffix of ['/users/1', '/posts/' + pizza.id, '/proofs/' + pizza.id + '/chunks/0']) {
      assert.equal((await fetch(url + suffix)).status, 403)
    }
    const exited = once(server, 'exit')
    server.kill()
    await exited
    await start()
    const refreshed = await a()
    assert.equal(refreshed.u, '1')
    assert.ok(refreshed.me.likes.includes(pizza.id))
    assert.equal(refreshed.posts.find((x) => x.id === pizza.id).reviews.length, 1)
    assert.equal((await a.proof(pizza.id)).status, 200)
    // The requester cleared this room. Only the other participant should still see the original.
    assert.ok(!refreshed.messages.some((m) => m.text === '비공개'))
    assert.ok((await b()).messages.some((m) => m.text === '비공개'))
    assert.ok(refreshed.alerts.length)
    assert.ok(refreshed.reports.some((r) => r.result === '검토 완료'))
  },
)
