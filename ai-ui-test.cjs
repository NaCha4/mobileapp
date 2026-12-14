// Offline UI integration. Browser uses demo accounts with stubbed AI responses.
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, MODE:'demo', BACKEND:'sqlite', PORT:'4497', DB:':memory:' },
  stdio: ['ignore','pipe','inherit'],
})
const origin = 'http://127.0.0.1:4497/'
;(async () => {
  await require('node:events').once(server.stdout, 'data')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport:{ width:360,height:800 },locale:'ko-KR' })
    page.setDefaultTimeout(7500)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort())
    await page.addInitScript(() => {
      window.calls = []
      window.ericaWeb = {
        aiAvailable: true,
        async request(data) {
          const r = await fetch('/api', data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {})
          if (!r.ok) throw Error('demo')
          return r.json()
        },
        async askAi(data) {
          window.calls.push(data)
          switch (data.task) {
            case 'draft': return { title:'계산기 대여', category:'학습용품', items:'계산기', price:3000, place:'제1공학관' }
            case 'photo': return { keywords:['보조배터리'], summary:'보조배터리' }
            case 'translate': return { translation:'I can lend it.' }
            case 'terms': return { price:4000,deposit:13000,place:'학생회관' }
            case 'receipt': return { items:'피자 1개',subtotal:15000,delivery:2000,discount:1000,total:16000 }
          }
        },
      }
    })
    const click = name => page.getByRole('button',{name,exact:true}).first().click()
    const go = route => page.goto(origin + '#' + route)
    const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true)
    await page.goto(origin)
    await page.locator('.banner.current').waitFor()
    const removed = page.getByText(/AI 검색|AI로 찾기|조건 검색/)
    assert.equal(await removed.count(),0)
    await click('검색')
    const search = page.getByRole('searchbox')
    await search.fill('피자')
    await page.locator('.row h3').filter({hasText:'피자'}).waitFor()
    assert.equal(await page.locator('.row h3').count(),1)
    assert.equal(await removed.count(),0)
    await go('search/ai')
    await search.waitFor()
    assert.equal(await removed.count(),0)
    assert.equal(await page.evaluate(() => window.calls.length),0)
    await go('rent')
    await page.getByRole('button',{name:'물품 사진 매칭'}).waitFor()
    await search.fill('계산기')
    await click('물품 사진 매칭')
    await fits()
    await page.locator('input[type=file]').setInputFiles('public/photos/pizza.jpg')
    await page.locator('.row h3').filter({hasText:'보조배터리'}).waitFor()
    await click('목록으로')
    assert.equal(await search.inputValue(),'계산기')
    await go('new/rent')
    await click('AI로 초안 작성')
    await page.getByLabel('거래 장소').fill('도서관')
    await page.getByLabel('초안 요청').fill('계산기 대여 3천원')
    await click('입력칸에 채우기')
    assert.equal(await page.getByLabel('거래 장소').inputValue(),'도서관')
    assert.equal(await page.getByLabel('제목',{exact:true}).inputValue(),'계산기 대여')
    await fits()
    await go('new/food')
    await page.getByText('주문 사진을 OpenAI에 보내 AI로 읽기').click()
    await page.locator('input[type=file]').setInputFiles('public/photos/pizza.jpg')
    await page.getByText('빈칸은 직접 입력해 주세요.').waitFor()
    assert.equal(await page.getByLabel('주문 총액 확인 (원)').inputValue(),'16000')
    await go('rent')
    await page.locator('.row h3').filter({hasText:'젠더'}).click()
    await click('빌려줄 수 있어요')
    await click('확인')
    await page.locator('.dock input').fill('빌려드릴게요. 010-0000-0000')
    await click('보내기')
    await click('번역')
    await click('English')
    await page.getByText('I can lend it.').waitFor()
    await fits()
    await go('activity')
    await click('설정')
    await click('민준')
    await page.locator('.row h3').filter({hasText:'젠더'}).click()
    await click('상대 선택')
    await click('확인')
    await click('거래 채팅')
    await click('거래 진행')
    await click('조건 제안·수정')
    await click('채팅에서 조건 채우기')
    await page.getByText(/반영한 조건/).waitFor()
    assert.equal(await page.locator('dialog input[name=price]').inputValue(),'4000')
    assert.equal(await page.locator('dialog input[name=deposit]').inputValue(),'13000')
    await fits()
    const actions = await page.evaluate(() => window.calls.map(c => c.task))
    assert.deepEqual(actions,['photo','draft','receipt','translate','terms'])
    assert.ok(await page.evaluate(() => window.calls.every(c =>
      !c.account && !c.text?.includes('010-0000') && (!c.image || c.image.startsWith('data:image/jpeg;base64,')))))
    assert.deepEqual(errors,[])
    console.log('Local search, rental photo matching, drafts, receipts, translation and terms OK')
  } finally { await browser.close() }
})().catch(e => { console.error(e);process.exitCode=1 }).finally(() => server.kill())
