const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, BACKEND: 'web', PORT: '4276' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const origin = 'http://127.0.0.1:4276',
  project = 'demo-erica-share'
const seed = Date.now()
const adminEmail = 'chief' + seed + '@hanyang.ac.kr'
let otpServer, app
;(async () => {
  await require('node:events').once(server.stdout, 'data')
  // Never use production credentials or deliver real mail from this test.
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
  const { createOtp, otpHandler } = await import('./functions/otp.mjs')
  app = require('firebase-admin/app').initializeApp({ projectId: project })
  const db = require('firebase-admin/firestore').getFirestore(app)
  const auth = require('firebase-admin/auth').getAuth(app)
  const inbox = new Map()
  let delivery
  let clock = Date.now()
  const verify = createOtp({
    db, now: () => clock, key: crypto.randomUUID(),
    send: async (email, code) => {
      inbox.set(email, code)
      if (delivery) {
        delivery.arrived.resolve(code)
        await delivery.release.promise
      }
    },
    issueLink: (email) => auth.generateSignInWithEmailLink(email, {
      url: origin + '/', handleCodeInApp: true,
    }),
  })
  otpServer = require('node:http').createServer(otpHandler(origin, verify))
  otpServer.listen(0, '127.0.0.1')
  await require('node:events').once(otpServer, 'listening')
  const endpoint = 'http://127.0.0.1:' + otpServer.address().port + '/otp'
  assert.equal((await fetch(endpoint, { method: 'POST' })).status, 403)
  const testEmail = 'otp' + seed + '@hanyang.ac.kr'
  const send = (email = testEmail) => verify({ action: 'code', email }, 'test')
  const check = (id, code) => verify({ action: 'login', email: testEmail, id, code }, 'test')
  assert.equal((await send('test@example.org')).status, 400)
  const first = (await send()).data
  assert.deepEqual(Object.keys(first).sort(), ['id', 'remaining', 'sent'])
  assert.equal(first.remaining, 180000)
  const original = inbox.get(testEmail)
  assert.equal((await send()).status, 429)
  clock += 31000
  const second = (await send()).data
  assert.equal((await check(first.id, original)).status, 400)
  const wrong = inbox.get(testEmail) === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await check(second.id, wrong)).status, 400)
  assert.equal((await check(second.id, inbox.get(testEmail))).status, 400)
  clock += 31000
  const third = (await send()).data
  clock += 180000
  assert.equal((await check(third.id, inbox.get(testEmail))).status, 400)
  const fourth = (await send()).data
  const race = await Promise.all([1, 2].map(() => check(fourth.id, inbox.get(testEmail))))
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 400])
  clock += 31000
  assert.equal((await send()).status, 429)
  console.log('OTP expiry, retry limits, resend, concurrent replay OK')
  const patch = await fetch(
    'http://127.0.0.1:8080/v1/projects/' + project + '/databases/(default)/documents/settings/roles',
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { adminEmail: { stringValue: adminEmail } } }),
    },
  )
  assert.ok(patch.ok)
  // Exercise the rules directly, including clients that bypass the login UI.
  for (const [email, emailVerified] of [
    ['unverified' + seed + '@hanyang.ac.kr', false],
    ['external' + seed + '@example.org', true],
  ]) {
    const password = crypto.randomUUID()
    const { uid } = await auth.createUser({ email, emailVerified, password })
    const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    })
    const { idToken } = await response.json()
    assert.ok(idToken)
    const headers = { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' }
    const docs = 'http://127.0.0.1:8080/v1/projects/' + project + '/databases/(default)/documents/'
    const profile = await fetch(docs + 'profiles/' + uid, {
      method: 'PATCH', headers,
      body: JSON.stringify({ fields: { name: { stringValue: '테스트' }, verified: { booleanValue: true } } }),
    })
    assert.equal(profile.status, 403)
    assert.equal((await fetch(docs + 'posts', { headers })).status, 403)
  }
  console.log('Unverified and non-school accounts denied OK')
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    async function login(email, otp = true, denyPosts = false) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      await page.route('**/otp-config.js', (route) => route.fulfill({
        contentType: 'text/javascript', body: 'export default ' + JSON.stringify(otp ? endpoint : ''),
      }))
      if (denyPosts) {
        // Exercise the restricted listing path without modifying even the emulator's rules.
        await page.route('**/firebase-web.js', async (route) => {
          const response = await route.fetch()
          const body = (await response.text()).replace("group('posts')", "group('_emailOtp')")
          await route.fulfill({ response, body })
        })
      }
      page.setDefaultTimeout(8000)
      page.on('pageerror', (e) => {
        console.log('page failed', new URL(page.url()).hash, e.stack)
        process.exitCode = 1
      })
      page.on('request', (r) => {
        if (r.url() === origin + '/api') throw Error('legacy API called')
      })
      await page.goto(origin)
      const submit = page.locator('button[type="submit"]')
      await page.getByRole('heading', { name: '학교 이메일을 입력해 주세요' }).waitFor()
      const initialAssets = await page.evaluate(() =>
        performance.getEntriesByType('resource').map(r => new URL(r.name).pathname))
      assert.deepEqual(initialAssets.filter(path => path.endsWith('.jsx')).sort(), ['/core.jsx', '/login.jsx'])
      assert.ok(initialAssets.includes('/vendor/erica-ui.woff2'))
      assert.ok(!initialAssets.includes('/vendor/pretendard.woff2'))
      assert.ok(!initialAssets.includes('/vendor/lucide.js'))
      const terms = page.getByRole('link', { name: '서비스 이용약관' })
      const policy = page.getByRole('dialog', { name: '에리카쉐어 서비스 이용약관' })
      assert.equal(await terms.evaluate(el => getComputedStyle(el).textDecorationLine), 'underline')
      assert.equal(await policy.count(), 0)
      assert.ok(await submit.isDisabled())
      const address = page.getByPlaceholder('id@hanyang.ac.kr')
      await address.fill(email.split('@')[0])
      await page.getByRole('button', { name: '@hanyang.ac.kr 붙이기' }).click()
      assert.equal(await address.inputValue(), email)
      if (email === adminEmail) {
        const before = page.url()
        await terms.click()
        await policy.getByText('송금과 환불은 회원이 직접 처리합니다.').waitFor()
        assert.equal(await policy.locator('details').count(), 8)
        await policy.getByText('AI 기능과 외부 정보 처리').click()
        await policy.getByText(/최근 대화 최대 12개/).waitFor()
        assert.doesNotMatch(await policy.innerText(), /OpenAI/)
        assert.equal(await policy.getByRole('link', { name:'외부 처리업체 개인정보처리방침' }).getAttribute('href'),
          'https://openai.com/policies/privacy-policy/')
        await page.keyboard.press('Escape')
        await policy.waitFor({ state:'hidden' })
        assert.equal(await address.inputValue(), email)
        assert.equal(page.url(), before)
      }
      if (otp) {
        const issue = page.getByRole('button', { name: '인증 코드 받기' })
        if (email === adminEmail) {
          await page.route(endpoint, route => route.fulfill({
            status: 503, headers: { 'Access-Control-Allow-Origin': origin }, json: { error: 'delivery' },
          }), { times: 1 })
          await issue.click()
          await page.getByRole('alert').filter({ hasText: '메일을 보내지 못했어요' }).waitFor()
        }
        delivery = { arrived: Promise.withResolvers(), release: Promise.withResolvers() }
        if (email === adminEmail) await page.getByRole('button', { name: '인증 코드 다시 받기' }).click()
        else await issue.click()
        const field = page.getByPlaceholder('숫자 6자리')
        await field.waitFor()
        await page.getByRole('heading', { name: '인증번호를 입력해 주세요' }).waitFor()
        assert.ok(await submit.isDisabled())
        assert.equal(await field.getAttribute('autocomplete'), 'one-time-code')
        if (email === adminEmail) {
          await page.setViewportSize({ width: 320, height: 400 })
          await page.waitForFunction(() => {
            const submit = document.querySelector('button[type=submit]').getBoundingClientRect()
            const link = document.querySelector('.policy-link').getBoundingClientRect()
            return link.top >= submit.bottom && link.bottom <= innerHeight && link.bottom >= innerHeight - 30
          })
          await terms.click()
          await policy.getByText('회원 탈퇴와 기록 보관').click()
          await policy.getByText(/삭제한 계정은 복구할 수 없습니다/).waitFor()
          assert.ok(await policy.evaluate(el => el.scrollWidth <= el.clientWidth &&
            el.querySelector('.terms-footer').getBoundingClientRect().bottom <= innerHeight + 1))
          await policy.getByRole('button', { name:'약관 닫기' }).click()
          await policy.waitFor({ state:'hidden' })
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          await page.setViewportSize({ width: 390, height: 844 })
        }
        assert.ok(await field.isEditable())
        assert.equal(await page.getByText('보내는 중…').count(), 0)
        assert.ok(await page.locator('.login-resend button').isDisabled())
        const digits = await Promise.race([delivery.arrived.promise,
          page.getByRole('alert').waitFor().then(() => { throw Error('OTP delivery failed') })])
        await field.fill(digits)
        assert.ok(await submit.isDisabled())
        delivery.release.resolve()
        delivery = undefined
        await page.locator('button[type=submit]:enabled').waitFor()
        assert.ok(await field.evaluate(el => document.activeElement === el && el.value.length === 6))
        await terms.click()
        await policy.getByRole('button', { name:'닫기', exact:true }).click()
        await policy.waitFor({ state:'hidden' })
        assert.ok(await field.evaluate((el, value) => el.value === value, digits))
        assert.equal(await address.inputValue(), email)
        await page.getByRole('button', { name: '인증하기' }).click()
      } else {
        await page.getByRole('button', { name: '로그인 링크 받기' }).click()
        await page.getByText('메일함을 확인해 주세요').waitFor()
        const codes = await (
          await fetch('http://127.0.0.1:9099/emulator/v1/projects/' + project + '/oobCodes')
        ).json()
        const code = codes.oobCodes.find((x) => x.email === email)
        const link = new URL(code.oobLink)
        link.host = '127.0.0.1:4276'
        link.pathname = '/'
        // Simulate the mail app opening a browser without the saved address.
        await page.evaluate(() => localStorage.removeItem('erica.login.email'))
        await page.goto(link.href)
        await page.getByPlaceholder('id@hanyang.ac.kr').fill(email)
        await page.getByRole('button', { name: '인증 완료' }).click()
      }
      await page.waitForSelector('.banners')
      assert.equal(await page.getByRole('dialog').count(), 0)
      assert.equal(await page.getByText(/서비스 이용약관|OpenAI/).count(), 0)
      const request = async (body) => page.evaluate((b) => window.ericaWeb.request(b), body)
      const state = await request()
      assert.equal(state.me.verified, true)
      assert.equal(new URL(page.url()).hash, '#home')
      assert.equal(await page.getByText(/소속 확인 대기/).count(), 0)
      if (!denyPosts) await page.getByRole('button', { name: '글쓰기' }).waitFor()
      console.log('signed in', state.admin, state.me?.verified)
      return { page, request, u: state.u }
    }
    const existing = await login(adminEmail, false, true)
    await existing.page.getByRole('alert').filter({ hasText: '게시글을 읽을 권한' }).waitFor()
    assert.equal((await existing.request()).postsDenied, true)
    console.log('Email re-entry with denied listing access OK')
    await existing.page.close()
    const a = await login(adminEmail),
      b = await login('guest' + seed + '@hanyang.ac.kr')
    assert.equal(a.u, existing.u)
    assert.ok((await a.request()).admin)
    assert.equal((await b.request()).admin, false)
    assert.equal((await db.doc('profiles/' + b.u).get()).get('verified'), true)
    assert.ok(!(await b.request()).postsDenied)
    await assert.rejects(() => a.request({ action: 'verifyCampus', target: b.u, allow: false }))
    const home = await a.request()
    assert.deepEqual(Object.keys(home.users), [a.u])
    assert.equal(home.me.bankBook, undefined)
    assert.deepEqual(home.reports, [])
    assert.deepEqual(await a.page.evaluate(() => [...loadViews.ready].sort()), ['common', 'feed', 'ux'])
    const clickAccount = (name) => a.page.getByRole('button', { name, exact: true }).click()
    const heading = (name) => a.page.getByRole('heading', { name, exact: true }).waitFor()
    const denyProfileWrite = (client, id, data) => client.page.evaluate(async ({ id, data }) => {
      const { getFirestore, doc, writeBatch } = await import('/vendor/firebase.js')
      const db = getFirestore()
      const batch = writeBatch(db)
      batch.update(doc(db, 'profiles', id), data)
      try {
        await batch.commit()
        throw Error('Unexpected profile update')
      } catch (e) {
        if (e.code !== 'permission-denied') throw e
      }
    }, { id, data })
    const jpeg = 'data:image/jpeg;base64,/9j/AA=='
    await denyProfileWrite(b, b.u, { verified: false })
    await denyProfileWrite(b, a.u, { verified: true, avatar: jpeg })
    await denyProfileWrite(a, b.u, { verified: false })
    await denyProfileWrite(a, a.u, { avatar: 'https://example.org/photo.jpg' })
    await denyProfileWrite(a, a.u, { avatar: jpeg.slice(0, -2) + 'a'.repeat(16384) })
    await denyProfileWrite(a, a.u, { email: 'private@example.org' })
    await clickAccount('내 활동')
    await a.page.locator('.profile').click()
    await heading('내 프로필')
    assert.equal(await a.page.getByText(adminEmail).count(), 0)
    await clickAccount('편집')
    await a.page.locator('dialog input[type=file]').setInputFiles('public/photos/pizza.jpg')
    await a.page.locator('.photo-editor img').waitFor()
    await a.page.getByLabel('닉네임').fill('테스트운영자')
    await clickAccount('저장')
    await heading('테스트운영자님')
    await a.page.locator('.account-hero img').waitFor()
    await clickAccount('뒤로')
    await clickAccount('설정')
    await heading('설정')
    await clickAccount('계정 정보')
    await a.page.getByText(adminEmail, { exact: true }).waitFor()
    await clickAccount('뒤로')
    await clickAccount('내 신고 내역')
    await heading('신고 내역')
    await clickAccount('뒤로')
    await heading('설정')
    await clickAccount('운영 관리')
    await heading('접수된 신고')
    assert.equal(await a.page.getByText(/소속 확인 대기|확인 후 승인/).count(), 0)
    assert.equal(await a.page.evaluate(async uid => {
      const { getFirestore, getDoc, doc } = await import('/vendor/firebase.js')
      try { await getDoc(doc(getFirestore(), 'people', uid)) }
      catch (error) { return error.code }
    }, b.u), 'permission-denied')
    await clickAccount('뒤로')
    await heading('설정')
    await clickAccount('뒤로')
    await heading('내 활동')
    await clickAccount('설정')
    await clickAccount('홈')
    await a.page.locator('.banners').waitFor()
    // A session opened by the previous release has no reliable in-app history.
    await a.page.evaluate(() => history.replaceState({ depth: true }, '', '#profile'))
    await a.page.reload()
    await heading('내 프로필')
    await a.page.locator('.account-hero img').waitFor()
    await denyProfileWrite(b, a.u, { avatar: '' })
    await b.page.goto(origin + '/#profile/' + a.u)
    await b.page.locator('.account-hero img').waitFor()
    assert.equal(await b.page.getByRole('button', { name: '편집' }).count(), 0)
    assert.equal(await b.page.getByText(adminEmail).count(), 0)
    await clickAccount('편집')
    await clickAccount('사진 삭제')
    await clickAccount('저장')
    await b.page.locator('.account-hero img').waitFor({ state: 'detached' })
    await clickAccount('뒤로')
    await a.page.locator('.banners').waitFor()
    console.log('Immediate access, profile, reports, admin privacy and back navigation OK')
    await b.page.goto(origin + '/#profile')
    await b.page.getByRole('button', { name: '입금 계좌 관리' }).click()
    await b.page.getByRole('heading', { name: '입금 계좌 관리' }).waitFor()
    const bankButton = (name) => b.page.getByRole('button', { name, exact: true })
    async function registerBank(bank, number) {
      await bankButton('계좌 추가').click()
      const dialog = b.page.locator('dialog')
      await dialog.getByLabel('은행', { exact: true }).fill(bank)
      await dialog.getByLabel('계좌번호').fill(number)
      await dialog.getByLabel('예금주').fill('테스트')
      await dialog.getByLabel(/메모/).fill('개인용')
      await dialog.getByRole('button', { name: '저장' }).click()
      await dialog.waitFor({ state: 'detached' })
    }
    await registerBank('가상은행', '000-222-444')
    await registerBank('예시은행', '001-333-555')
    await b.page.evaluate(async (uid) => {
      const { getFirestore, doc, setDoc } = await import('/vendor/firebase.js')
      const ref = doc(getFirestore(), 'people', uid, 'private', 'bankAccounts')
      const valid = { bank: '예시', number: '123456', holder: '이름', memo: '' }
      for (const bad of [
        { revision: 2, entries: [] },
        { revision: 3, entries: [{ ...valid, secret: true }] },
        { revision: 3, entries: [{ ...valid, number: '1-2-3-4' }] },
        { revision: 3, entries: Array(11).fill(valid) },
      ]) {
        try {
          await setDoc(ref, bad)
          throw Error('Unexpected bank book update')
        } catch (e) {
          if (e.code !== 'permission-denied') throw e
        }
      }
    }, b.u)
    // Wait for the rejected optimistic write to roll back in the live UI.
    await b.page.waitForFunction(() => document.querySelectorAll('.bank-card').length === 2)
    await bankButton('대표계좌로 지정').click()
    await b.page.locator('.primary-bank').getByText('예시은행').waitFor()
    await b.page.reload()
    await b.page.locator('.primary-bank').getByText('예시은행').waitFor()
    await b.page.goto(origin + '/#home')
    await b.page.locator('.banners').waitFor()
    assert.equal((await b.request()).me.bankBook, undefined)
    assert.equal((await a.request()).users[b.u], undefined)
    await a.page.goto(origin + '/#profile/' + b.u)
    await a.page.locator('.account-hero').waitFor()
    assert.equal((await a.request()).users[b.u].bankBook, undefined)
    await a.page.evaluate(async (uid) => {
      const { getFirestore, doc, getDoc, setDoc } = await import('/vendor/firebase.js')
      const ref = doc(getFirestore(), 'people', uid, 'private', 'bankAccounts')
      for (const run of [() => getDoc(ref), () => setDoc(ref, { revision: 4, entries: [] })]) {
        try {
          await run()
          throw Error('Another user can access the bank book')
        } catch (e) {
          if (e.code !== 'permission-denied') throw e
        }
      }
    }, b.u)
    await b.page.goto(origin + '/#new/food')
    const thumb = b.page.getByLabel('글 썸네일')
    await thumb.setInputFiles('public/photos/pizza.jpg')
    const previewImage = b.page.getByAltText('선택한 썸네일')
    await previewImage.waitFor()
    const thumbnail = await previewImage.getAttribute('src')
    assert.match(thumbnail, /^data:image\/jpeg;base64,/)
    await b.page.getByRole('button', { name: '기본값으로' }).click()
    assert.equal(await previewImage.count(), 0)
    const bankInput = b.page.locator('.bank-picker input[name=account]')
    await bankInput.waitFor({state: 'attached'})
    assert.equal(await bankInput.inputValue(), '예시은행 001-333-555 (예금주 테스트)')
    await b.page.locator('.bank-extra summary').click()
    await b.page.locator('.bank-picker [role=combobox]').click()
    await b.page.getByRole('option', { name: /가상은행/ }).click()
    assert.equal(await bankInput.inputValue(), '가상은행 000-222-444 (예금주 테스트)')
    assert.equal(await b.page.evaluate(() => JSON.stringify(localStorage).includes('000-222-444')), false)
    await b.page.goto(origin + '/#banks')
    await b.page.locator('.bank-card:not(.primary-bank)').getByText('수정').click()
    await b.page.locator('dialog').getByLabel('메모 (선택)').fill('대여용')
    await b.page.locator('dialog').getByText('저장', { exact: true }).click()
    await b.page.getByText(/예금주 테스트 · 대여용/).waitFor()
    await b.page.locator('.primary-bank').getByText('수정').click()
    await bankButton('삭제').click()
    await bankButton('삭제 확인').click()
    await b.page.locator('.primary-bank').getByText('가상은행').waitFor()
    console.log('Private account book, default, editing, deletion and payment selection OK')
    const base = {
      title: '시험용 음식',
      body: '시연',
      category: '피자',
      place: '학교',
      at: Date.now() + 3600000,
      end: Date.now() + 7200000,
      items: '한 판',
      cap: 2,
      subtotal: 15000,
      delivery: 2000,
      discount: 1000,
      total: 16000,
      account: '테스트',
      price: 1000,
      deposit: 5000,
    }
    async function make(kind, overrides = {}) {
      const out = await a.request({
        ...base,
        ...overrides,
        action: 'create',
        kind,
        key: crypto.randomUUID(),
      })
      const pid = out.created
      for (const { page } of [a, b]) {
        await page.evaluate((id) => (location.hash = 'detail/' + id), pid)
        await page.waitForFunction(
          async (id) => (await window.ericaWeb.request()).posts.some((p) => p.id === id),
          pid,
        )
      }
      async function step(user, action, fields = {}) {
        console.log(kind, action)
        const read = async () => (await user.request()).posts.find((x) => x.id === pid)
        const before = await read()
        const data = await user.request({ action, pid, revision: before.revision, ...fields })
        const next = data.posts.find((x) => x.id === pid)
        if (!['chat', 'like', 'report'].includes(action))
          await (user === a ? b : a).page.waitForFunction(
            async ([id, rev]) =>
              (await window.ericaWeb.request()).posts.find((x) => x.id === id)?.revision > rev,
            [pid, before.revision],
          )
        return next
      }
      step.pid = pid
      return step
    }
    // Exercise the server rule independently of the UI and the domain view.
    async function checkAccount(user, id, expected) {
      const result = await user.page.evaluate(async id => {
        const { getFirestore, getDoc, doc } = await import('/vendor/firebase.js')
        const db = getFirestore()
        if ('account' in (await getDoc(doc(db, 'posts', id))).data()) throw Error('Public account')
        try {
          const snap = await getDoc(doc(db, 'posts', id, 'private', 'data'))
          if (snap.metadata.fromCache) throw Error('Expected a server result')
          return snap.data()?.account
        } catch (e) {
          if (e.code === 'permission-denied') return null
          throw e
        }
      }, id)
      assert.equal(result, expected)
      assert.equal((await user.request()).posts.find(p => p.id === id).account, expected)
    }
    const tag = '검증' + seed
    let f = await make('food', { title: tag + ' 피자', thumbnail })
    await b.page.locator('.cover img[src^="data:image/jpeg"]').waitFor()
    const restored = await f(a, 'edit', { ...base, kind:'food', title: tag + ' 피자', thumbnail:'' })
    assert.equal(restored.photo, 'pizza')
    await a.request({
      ...base,
      action: 'create',
      kind: 'food',
      key: crypto.randomUUID(),
      title: tag + ' 치킨',
      category: '치킨',
      subtotal: 9000,
      total: 10000,
      at: base.at + 900000,
    })
    await b.page.goto(origin + '/#food')
    const search = b.page.getByRole('searchbox')
    await search.fill(tag)
    await b.page.waitForFunction(() => document.querySelectorAll('.row').length === 2, null, {
      polling: 200, timeout: 14000,
    })
    const first = b.page.locator('.row h3').first()
    const sort = b.page.getByRole('combobox', { name: '정렬' })
    await sort.click()
    await b.page.getByRole('option', { name: '낮은 가격순' }).click()
    assert.equal(await first.innerText(), tag + ' 치킨')
    await sort.click()
    await b.page.getByRole('option', { name: '마감순' }).click()
    assert.equal(await first.innerText(), tag + ' 피자')
    await b.page.getByRole('button', { name: '카테고리 모두 보기' }).click()
    await b.page.getByRole('dialog', { name: '카테고리 선택' })
      .getByRole('button', { name: '피자', exact: true }).click()
    assert.equal(await b.page.locator('.row').count(), 1)
    await search.fill('없는 메뉴 ' + seed)
    await b.page.getByText('검색 결과가 없어요').waitFor()
    await search.fill(tag)
    await first.click()
    await b.page.getByRole('button', { name: '파티 참여하기' }).waitFor()
    console.log('검색, 가격·마감 정렬, 필터, 빈 결과 OK')
    await b.page.evaluate(async (id) => {
      const { getFirestore, getDoc, doc, setDoc } = await import('/vendor/firebase.js')
      const db = getFirestore()
      for (const op of [
        () => getDoc(doc(db, 'posts', id, 'private', 'data')),
        () => setDoc(doc(db, 'settings', 'roles'), { adminEmail: 'bad' }),
      ]) {
        try {
          await op()
          throw Error('unexpected access')
        } catch (e) {
          if (e.code !== 'permission-denied') throw e
        }
      }
    }, f.pid)
    await f(b, 'like')
    assert.ok((await b.request()).me.likes.includes(f.pid))
    await f(b, 'join')
    await a.page.goto(origin + '/#chats')
    await f(b, 'chat', { text: '안녕하세요' })
    await a.page.locator('nav .chat-count').filter({ hasText: '1' }).waitFor()
    await a.page.locator('.chat-row').filter({ hasText: '안녕하세요' }).click()
    await a.page.locator('.bubble p').filter({ hasText: '안녕하세요' }).first().waitFor()
    await a.page.locator('nav .chat-count').waitFor({ state: 'detached' })
    await a.page.getByRole('button', { name: '거래 진행' }).click()
    await a.page.getByRole('button', { name: '계좌 복사' }).waitFor()
    await a.page.goto(origin + '/#chats')
    await a.page.reload()
    await a.page.locator('.chat-row').filter({ hasText: '안녕하세요' }).waitFor()
    assert.equal(await a.page.locator('nav .chat-count').count(), 0)
    assert.ok((await a.request()).alerts.some((x) => x.pid === f.pid && x.text.includes('메시지')))
    await a.page.locator('.chat-row').filter({ hasText: '안녕하세요' }).click()
    const clear = a.page.getByRole('button', { name: '대화 삭제', exact: true })
    const sheet = a.page.getByRole('dialog', { name: '대화를 삭제할까요?' })
    await clear.click()
    await sheet.getByRole('button', { name: '취소' }).click()
    await a.page.locator('.bubble p').filter({ hasText: '안녕하세요' }).waitFor()
    await clear.click()
    await sheet.getByRole('button', { name: '삭제', exact: true }).click()
    await a.page.getByLabel('채팅 검색').waitFor()
    await a.page.reload()
    await a.page.getByLabel('채팅 검색').waitFor()
    assert.equal(await a.page.locator('.chat-row').filter({ hasText: tag + ' 피자' }).count(), 0)
    assert.ok((await a.request()).me.chatClears[f.pid + ':'])
    await b.page.goto(origin + '/#chat/' + f.pid + '/')
    await b.page.locator('.bubble p').filter({ hasText: '안녕하세요' }).waitFor()
    await b.page.getByText('상대방이 대화를 나갔어요. 거래가 종료됐어요.').waitFor()
    await assert.rejects(()=>f(b,'chat',{text:'다시 만나요'}),/종료/)
    assert.equal((await a.request()).posts.find(x=>x.id===f.pid).stage,'cancel')
    console.log('Clear chat closes both sides and persists across reload OK')
    f = await make('food', { title: tag + ' 피자2' })
    await f(b,'join')
    await a.page.goto(origin + '/#detail/' + f.pid)
    await assert.rejects(() => f(b, 'sent', { amount: 1 }), /금액/)
    await assert.rejects(() => f(a, 'order', { actual: 16000 }), /지금은/)
    await f(b, 'sent', { amount: 8000 })
    await f(a, 'received', { target: b.u })
    const image =
      'data:image/jpeg;base64,' +
      require('fs').readFileSync('public/photos/pizza.jpg').toString('base64')
    await f(a, 'order', { actual: 16000, image, eta: '오후 6시' })
    await b.page.locator('img.proof').waitFor({ state: 'attached' })
    await b.page.waitForFunction(() => document.querySelector('img.proof')?.naturalWidth > 0)
    await f(a, 'pickup', { notice: '수령해주세요' })
    await f(b, 'confirm')
    await f(a, 'confirm')
    await b.page.goto(origin + '/#chats')
    await b.page.getByRole('button', { name: /종료된 채팅/ }).click()
    await b.page.locator('.chat-row').filter({ hasText: tag + ' 피자2' }).click()
    await b.page.getByText('종료된 채팅이에요.').waitFor()
    await b.page.locator('.chat-event').filter({ hasText: '오후 6시' }).waitFor()
    assert.equal(await b.page.getByPlaceholder('메시지 입력').count(), 0)
    await assert.rejects(() => f(b, 'chat', { text: '종료 후' }), /종료/)
    await f(a, 'review', { target: b.u, stars: 5, text: '좋아요' })
    assert.equal((await b.request()).users[b.u].score, '5.0')
    await a.page.goto(origin + '/#profile/' + b.u)
    await a.page.getByText('★ 5.0', { exact: true }).waitFor()
    await a.page.getByText('1건', { exact: true }).waitFor()
    await clickAccount('받은 거래 후기')
    await a.page.getByText('좋아요', { exact: true }).waitFor()
    await b.page.goto(origin + '/#activity')
    await b.page.getByRole('button', { name: '완료', exact: true }).click()
    await b.page.getByText(tag + ' 피자2', { exact: true }).waitFor()
    const r = await make('rent')
    await r(b, 'join')
    await r(b, 'chat', { room: b.u, text: '안녕하세요' })
    await r(a, 'choose', { target: b.u })
    await bankButton('조건 제안·수정').click()
    await bankInput.waitFor({ state: 'attached' })
    assert.equal(await bankInput.inputValue(), '가상은행 000-222-444 (예금주 테스트)')
    await r(b, 'terms', { account: '테스트' })
    await checkAccount(a, r.pid, null)
    await checkAccount(b, r.pid, '테스트')
    await a.page.getByRole('button', { name: '대여 조건에 동의' }).first().waitFor()
    await b.page.getByRole('alert').filter({ hasText: '거래 조건이 바뀌었어요' }).waitFor()
    assert.equal(await bankButton('제안하고 내 동의 확정').count(), 0)
    await bankButton('닫고 거래 확인하기').click()
    await b.page.locator('.panel h3').filter({ hasText: '동의 대기' }).waitFor()
    await bankButton('조건 제안·수정').click()
    await bankInput.waitFor({ state: 'attached' })
    assert.equal(await bankInput.inputValue(), '테스트')
    await bankButton('닫기').click()
    await r(a, 'terms', { price: 1200 })
    await assert.rejects(() => r(a, 'agree'), /이미 확인/)
    await r(b, 'terms', { price: 1000, account: '테스트' })
    await r(a, 'agree')
    await checkAccount(a, r.pid, '테스트')
    await r(b, 'terms', { account: '수정계좌' })
    await checkAccount(a, r.pid, null)
    await r(a, 'agree')
    await checkAccount(a, r.pid, '수정계좌')
    await r(a, 'sent', { amount: 6000 })
    await r(b, 'received', { target: a.u })
    await r(a, 'confirm')
    await r(b, 'confirm')
    await r(a, 'return')
    await r(b, 'confirm')
    await r(a, 'confirm')
    await r(b, 'deposit', { amount: 5000 })
    assert.equal((await r(a, 'returned')).stage, 'done')
    await r(b, 'report', { reason: '검토요청' })
    assert.equal((await a.request()).reports.length, 0)
    await a.page.evaluate(() => { location.hash = 'admin' })
    await a.page.waitForFunction(
      async (id) => (await window.ericaWeb.request()).reports.some((r) => r.pid === id),
      r.pid,
    )
    const rid = (await a.request()).reports.find((x) => x.pid === r.pid).id
    await a.request({ action: 'resolve', rid, result: '확인' })
    const early = await make('rent')
    await early(b, 'join')
    await early(a, 'choose', { target:b.u })
    await early(b, 'terms', { account:'비공개' })
    await early(a, 'cancel', { reason:'일정 변경' })
    await checkAccount(a, early.pid, null)
    assert.equal((await a.request()).posts.find(p => p.id === early.pid).reason, '일정 변경')
    assert.equal((await b.request()).posts.find(p => p.id === early.pid).reason, '일정 변경')
    const free = await make('rent')
    await free(b, 'join')
    await free(a, 'choose', { target:b.u })
    await free(b, 'terms', { account:'비공개' })
    await free(a, 'terms', { price:0, deposit:0 })
    await free(b, 'agree')
    await checkAccount(a, free.pid, null)
    await free(a, 'cancel', { reason:'무료 거래 취소' })
    const cancel = await make('food')
    await cancel(a, 'edit', { ...base, kind: 'food', account: '변경한 계좌' })
    await cancel(b, 'join')
    await cancel(b, 'leave')
    await cancel(b, 'join')
    await cancel(b, 'sent', { amount: 8000 })
    await cancel(a, 'reject', { target: b.u })
    await cancel(b, 'sent', { amount: 8000 })
    await cancel(a, 'cancel', { reason: '매장 휴무' })
    await cancel(a, 'refund', { amount: 8000 })
    assert.equal((await cancel(b, 'refund', { amount: 8000 })).stage, 'cancel')
    const del = await make('rent')
    await del(a, 'delete')
    const c = await login('third' + seed + '@hanyang.ac.kr')
    assert.equal((await c.request()).me.verified, true)
    const race = await make('food')
    await c.page.waitForFunction(
      async (pid) => (await window.ericaWeb.request()).posts.some((x) => x.id === pid),
      race.pid,
    )
    const results = await Promise.allSettled(
      [b, c].map((x) => x.request({ action: 'join', pid: race.pid, revision: 0 })),
    )
    assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
    await a.page.waitForFunction(
      async (id) => (await window.ericaWeb.request()).posts.find((x) => x.id === id).stage === 'pay',
      race.pid,
    )
    const party = (await a.request()).posts.find((x) => x.id === race.pid)
    assert.equal(party.members.length, 2)
    const outside = party.members.includes(b.u) ? c : b
    await outside.page.goto(origin + '/#detail/' + race.pid)
    await outside.page.waitForFunction(async id =>
      (await window.ericaWeb?.request())?.posts.some(p => p.id === id && p.stage === 'pay'), race.pid)
    await checkAccount(outside, race.pid, null)
    console.log('동시 참여 최종 1명만 승인 OK')
    const team = await make('food', { cap: 3, title: tag + ' 세 명', total: 18000, subtotal: 17000 })
    await team(b, 'join')
    await checkAccount(a, team.pid, '테스트')
    await checkAccount(b, team.pid, null)
    await c.page.goto(origin + '/#detail/' + team.pid)
    const sync = async (user, id, stage, revision = 0) =>
      user.page.waitForFunction(
        async ([pid, status, rev]) => {
          const p = (await window.ericaWeb.request()).posts.find((x) => x.id === pid)
          return p?.stage === status && p.revision >= rev
        },
        [id, stage, revision],
      )
    await sync(c, team.pid, 'open', 1)
    const third = async (action, fields = {}) => {
      const p = (await c.request()).posts.find((x) => x.id === team.pid)
      return c.request({ action, pid: p.id, revision: p.revision, ...fields })
    }
    await third('join')
    await sync(b, team.pid, 'pay')
    await checkAccount(b, team.pid, '테스트')
    await third('leave')
    await sync(b, team.pid, 'open', 3)
    await checkAccount(b, team.pid, null)
    await checkAccount(c, team.pid, null)
    await third('join')
    await sync(b, team.pid, 'pay', 4)
    await checkAccount(b, team.pid, '테스트')
    await team(b, 'sent', { amount: 6000 })
    assert.equal((await team(a, 'received', { target: b.u })).stage, 'pay')
    await sync(c, team.pid, 'pay', 6)
    await third('sent', { amount: 6000 })
    await sync(a, team.pid, 'pay', 7)
    assert.equal((await team(a, 'received', { target: c.u })).stage, 'order')
    console.log('3인 파티 전원 입금 후에만 주문 가능 OK')
    const inquiries = await make('rent', { title: tag + ' 문의' })
    await inquiries(b, 'join')
    await inquiries(b, 'chat', { room: b.u, text: '문의 A' })
    // An unrelated food detail no longer subscribes to every new rental.
    assert.ok(!(await c.request()).posts.some(p=>p.id===inquiries.pid))
    await c.page.goto(origin + '/#detail/' + inquiries.pid)
    await sync(c, inquiries.pid, 'open', 1)
    await c.request({ action: 'join', pid: inquiries.pid, revision: 1 })
    await c.page.goto(origin + '/#chat/' + inquiries.pid + '/' + c.u)
    await c.request({ action: 'chat', pid: inquiries.pid, room: c.u, text: '문의 B' })
    await c.page.getByText('문의 B', { exact: true }).waitFor()
    assert.ok(!(await c.request()).chats.some((x) => x.pid === inquiries.pid && x.room === b.u))
    assert.equal(
      (await c.request()).messages.some((m) => m.text === '문의 A'),
      false,
    )
    await a.page.goto(origin + '/#chats')
    await a.page.getByLabel('채팅 검색').fill(tag + ' 문의')
    const inquiryB = a.page.locator('.chat-row').filter({ hasText: '문의 B' })
    await inquiryB.waitFor()
    const box = await inquiryB.boundingBox()
    await a.page.mouse.move(box.x + 230, box.y + 38)
    await a.page.mouse.down()
    await a.page.mouse.move(box.x + 100, box.y + 38, { steps: 8 })
    await a.page.mouse.up()
    await a.page.getByRole('button', { name: '삭제', exact: true }).click()
    await sheet.getByRole('button', { name: '삭제', exact: true }).click()
    await sheet.waitFor({ state: 'hidden' })
    await inquiryB.waitFor({ state: 'detached' })
    assert.equal(new URL(a.page.url()).hash, '#chats')
    assert.equal(await a.page.getByLabel('채팅 검색').inputValue(), tag + ' 문의')
    assert.ok((await a.request()).me.chatClears[inquiries.pid + ':' + c.u])
    await c.page.getByText('문의 B', { exact: true }).waitFor()
    await c.page.getByText('상대방이 대화를 나갔어요. 거래가 종료됐어요.').waitFor()
    console.log('Swipe from filtered inbox closes only the selected rental room OK')
    await a.page.locator('.chat-row').filter({ hasText: '문의 A' }).click()
    await a.page.getByText('문의 A', { exact: true }).waitFor()
    assert.equal(
      (await a.request()).messages.some((m) => m.text === '문의 B'),
      false,
    )
    await a.page.getByRole('button', { name: '상대 선택' }).click()
    await a.page.getByRole('button', { name: '확인', exact: true }).click()
    await c.page.getByText('종료된 채팅이에요.').waitFor()
    await a.page.getByRole('button', { name: '거래 진행' }).click()
    await a.page.getByRole('button', { name: '조건 제안·수정' }).waitFor()
    await assert.rejects(() => c.request({ action: 'chat', pid: inquiries.pid, room: c.u, text: '종료 후' }), /종료/)
    // Bypass the UI and transaction model to check the actual Firestore boundary.
    await c.page.evaluate(async ({ pid, host, own, other }) => {
      const { getFirestore, getDocs, getDoc, collection, doc, setDoc } = await import('/vendor/firebase.js')
      const db = getFirestore()
      const messages = (key) => collection(db, 'posts', pid, 'rooms', key, 'messages')
      const denied = async (operation) => {
        try {
          await operation()
          throw Error('unexpected chat access')
        } catch (e) {
          if (e.code !== 'permission-denied') throw e
        }
      }
      await denied(() => getDocs(messages(other)))
      await denied(() => getDoc(doc(db, 'people', host, 'chatReads', pid + ':' + other)))
      const clear = (owner, key) => doc(db, 'people', owner, 'chatClears', pid + ':' + key)
      await denied(() => getDoc(clear(host, own)))
      await denied(() => setDoc(clear(host, own), { pid, room: own, at: Date.now() }))
      await denied(() => setDoc(clear(own, other), { pid, room: other, at: Date.now() }))
      await denied(() => setDoc(clear(own, own), { pid, room: own, at: Date.now(), text: 'extra' }))
      const msg = { id: 'forbidden', host, pid, from: own, room: own, at: Date.now(), text: 'test' }
      await denied(() => setDoc(doc(messages(own), msg.id), msg))
      await denied(() => setDoc(doc(messages(other), msg.id), { ...msg, room: other }))
      await denied(() => setDoc(doc(db, 'people', own, 'chatReads', pid + ':' + own),
        { pid, room: own, mid: 'missing', at: Date.now() }))
    }, { pid: inquiries.pid, host: a.u, own: c.u, other: b.u })
    console.log('대여 문의 분리, 읽음 기록, 미선정 문의 종료 및 직접 접근 차단 OK')
    await c.page.goto(origin + '/#chat/' + r.pid + '/' + b.u)
    await assert.rejects(
      () => c.request({ action: 'chat', room: b.u, pid: r.pid, text: '비참여자' }),
      /대화에 참여/,
    )
    assert.equal((await c.request()).messages.length, 0)
    await require('./lending-web.cjs')(a,b,c,origin)
    await b.request({ action: 'block', target: a.u })
    await assert.rejects(() => b.request({ action: 'chat', pid: f.pid, text: '차단 확인' }), /차단/)
    await b.request({ action: 'block', target: a.u })
    await a.page.goto(origin + '/#new/food')
    const title = a.page.getByPlaceholder('함께 주문할 음식은 무엇인가요?')
    await a.page.locator('.post-extra summary').click()
    await title.fill(tag)
    await a.page.reload()
    await title.waitFor()
    assert.equal(await title.inputValue(), tag)
    await a.page
      .locator('.upload input[type=file]')
      .setInputFiles({ name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('test') })
    await a.page.getByText(/8MB 이하만/).waitFor()
    await assert.rejects(
      () => a.request({ ...base, action: 'create', kind: 'food', key: crypto.randomUUID(), total: 4 }),
      /합계/,
    )
    console.log('비참여자 채팅, 차단, 임시저장 복구, 파일 형식과 총액 검사 OK')
    await b.request({ action: 'seen' })
    await b.request({ action: 'name', name: '변경함' })
    await b.page.goto(origin + '/#profile')
    await b.page.reload({ waitUntil: 'load' })
    await b.page.getByText('변경함님', { exact: true }).waitFor()
    await b.page.goto(origin + '/#settings')
    await b.page.getByRole('button', { name: '로그아웃' }).click()
    await b.page.getByRole('button', { name: '인증 코드 받기' }).waitFor()
    assert.equal((await b.request()).u, null)
    // Recreate a waiting account from an older release in the local emulator.
    const prefs = await db.doc('people/' + b.u).get()
    await db.doc('profiles/' + b.u).update({ verified: false })
    clock += 31000
    const returning = await login('guest' + seed + '@hanyang.ac.kr')
    assert.equal(returning.u, b.u)
    assert.equal((await returning.request()).me.name, '변경함')
    assert.equal((await db.doc('profiles/' + b.u).get()).get('verified'), true)
    assert.deepEqual((await db.doc('people/' + b.u).get()).data(), prefs.data())
    console.log('WEB SDK OK')
  } finally {
    await browser.close()
  }
})()
  .catch((e) => {
    console.error(e.stack)
    process.exitCode = 1
  })
  .finally(async () => {
    server.kill()
    otpServer?.close()
    if (app) await require('firebase-admin/app').deleteApp(app)
  })
