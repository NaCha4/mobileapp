const { chromium } = require('playwright-core'),
  { spawn } = require('node:child_process')
require('fs').mkdirSync('.tools', { recursive: true })
const server = spawn(process.execPath, ['server.mjs'], {
  env: {
    ...process.env,
    MODE: 'demo',
    BACKEND: process.env.BACKEND === 'emulator' ? 'emulator' : 'sqlite',
    PORT: '4275',
    DB: ':memory:',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
;(async () => {
  await Promise.race([
    require('node:events').once(server.stdout, 'data'),
    require('node:events')
      .once(server, 'exit')
      .then(() => {
        throw Error('Server startup failed')
      }),
  ])
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' })
    page.on('pageerror', (e) => {
      process.exitCode = 1
      console.log('pageerror', e.stack)
    })
    page.on('console', (m) => console.log(m.type(), m.text().slice(0, 900)))
    page.setDefaultTimeout(4500)
    await page.goto('http://127.0.0.1:4275')
    await page.waitForSelector('.banner')
    const shot = async (n) => page.screenshot({ path: '.tools/' + n + '.png' })
    await shot('home')
    const banners = page.locator('.banners')
    await banners.locator('.b1.current').waitFor({ timeout: 8000 })
    await banners.getByRole('button', { name: '배너 일시정지' }).click()
    await banners.getByRole('button', { name: '다음 배너' }).click()
    await banners.locator('.b0.current').waitFor()
    await banners.getByRole('button', { name: '배너 자동 재생' }).click()
    await page.setViewportSize({ width: 1280, height: 940 })
    await banners.locator('.pager').waitFor({ state: 'hidden' })
    await banners.locator('.b1').waitFor()
    await shot('wide')
    await page.setViewportSize({ width: 360, height: 800 })
    const click = async (name) => page.getByRole('button', { name, exact: true }).first().click()
    const selectedTab = (name) =>
      page.locator('nav [aria-current="page"]').filter({ hasText: name }).waitFor()
    await page.emulateMedia({ colorScheme: 'dark' })
    await click('내 활동')
    await page.locator('.profile').click()
    await page.locator('html[data-theme="dark"] .account-hero').waitFor()
    await shot('my-profile')
    await click('편집')
    await page.getByLabel('닉네임').fill('임시 이름')
    await click('닫기')
    await click('받은 거래 후기')
    await page.getByText('아직 받은 후기가 없어요').waitFor()
    await click('뒤로')
    await click('작성한 모집 글')
    await page.getByRole('heading', { name: '작성한 모집 글' }).waitFor()
    await click('뒤로')
    await page.locator('.profile-stats').waitFor()
    await click('뒤로')
    await click('설정')
    await page.getByRole('switch').click()
    await click('라이트 모드로 전환')
    await page.reload()
    await page.locator('html[data-theme="light"] [role="switch"][aria-checked="false"]').waitFor()
    await page.getByRole('switch').click()
    await shot('settings')
    await click('차단 사용자 관리')
    await page.getByText('차단한 사용자가 없어요').waitFor()
    await click('뒤로')
    await click('다크 모드로 전환')
    await click('내 신고 내역')
    await page.locator('html[data-theme="dark"] h1').filter({ hasText: '신고 내역' }).waitFor()
    await click('뒤로')
    await click('라이트 모드로 전환')
    await click('홈')
    await page.waitForSelector('.banner')
    console.log('profile, system theme, persistence and manual override OK')
    await page.locator('.food h3').first().click()
    await page.waitForSelector('.dock')
    await page.locator('nav').waitFor({ state: 'hidden' })
    await shot('detail')
    await click('파티 참여하기')
    await click('확인')
    await page.waitForSelector('.panel')
    await click('파티 채팅')
    await page.locator('.dock input').fill('안녕하세요')
    await click('보내기')
    await page.waitForSelector('.bubble')
    await page.goto('http://127.0.0.1:4275/#home')
    await click('글쓰기')
    await click('반띵 파티 만들기')
    await page.waitForSelector('.upload')
    await shot('editor')
    const receipt = await page.evaluate(() => {
      let c = document.createElement('canvas')
      c.width = 650
      c.height = 340
      let g = c.getContext('2d')
      g.fillStyle = '#fff'
      g.fillRect(0, 0, 650, 340)
      g.fillStyle = '#000'
      g.font = '34px Pretendard'
      ;['피자  15,000원', '배달비  2,000원', '할인  1,000원', '총액  16,000원'].forEach((l, i) =>
        g.fillText(l, 50, 55 + i * 70),
      )
      return c.toDataURL().split(',')[1]
    })
    require('fs').writeFileSync('.tools/receipt.png', Buffer.from(receipt, 'base64'))
    await page.locator('input[type=file]').setInputFiles('.tools/receipt.png')
    await page.waitForFunction(
      () =>
        document.querySelector('.scan') && !document.querySelector('.scan').innerText.includes('읽고'),
      null,
      { timeout: 18000 },
    )
    console.log(await page.locator('.scan').innerText())
    await page.getByPlaceholder('함께 주문할 음식은 무엇인가요?').fill('시연 피자')
    await page.getByPlaceholder('은행명, 계좌번호, 예금주').fill('테스트 계좌')
    await page.getByLabel('수령 장소').fill('학생회관')
    require('node:assert/strict').deepEqual(
      await page.locator('input[type=number]').evaluateAll((xs) => xs.map((x) => x.value)),
      ['15000', '2000', '1000', '2', '16000'],
    )
    await click('내용 확인')
    await click('등록하기')
    await page.waitForSelector('.cover')
    await click('뒤로')
    await page.goto('http://127.0.0.1:4275/#rent')
    await page.locator('.row h3').first().click()
    await click('빌려줄 수 있어요')
    await click('확인')
    await page.locator('.dock input').fill('빌려드릴게요')
    await click('보내기')
    await page.waitForSelector('.bubble')
    await page.goto('http://127.0.0.1:4275/#activity')
    await click('설정')
    await selectedTab('내 활동')
    await click('민준')
    await page.locator('.row h3').filter({ hasText: '젠더' }).click()
    await click('상대 선택')
    await click('확인')
    await page.getByText('조건 협의 · 대여 요청자').waitFor()
    async function openAs(name, title) {
      await page.goto('http://127.0.0.1:4275/#activity')
      await click('설정')
      await click(name)
      await page.locator('.row h3').filter({ hasText: title }).first().click()
    }
    const confirm = async (label, amount) => {
      await click(label)
      if (amount) await page.locator('dialog input[type=number]').fill(String(amount))
      await click('확인')
      await page.waitForSelector('dialog', { state: 'hidden' })
    }
    await openAs('윤서', '젠더')
    await click('조건 제안·수정')
    await page.getByLabel('입금 계좌').fill('테스트 은행')
    await click('제안하고 내 동의 확정')
    await page.waitForSelector('dialog', { state: 'hidden' })
    await openAs('민준', '젠더')
    await confirm('대여 조건에 동의')
    await confirm('송금 완료 표시', 12000)
    await openAs('윤서', '젠더')
    await confirm('입금 확인')
    await confirm('상태와 구성품 확인 완료')
    await openAs('민준', '젠더')
    await confirm('상태와 구성품 확인 완료')
    await confirm('반납 확인 요청')
    await confirm('상태와 구성품 확인 완료')
    await openAs('윤서', '젠더')
    await confirm('상태와 구성품 확인 완료')
    await confirm('보증금 반환 표시', 10000)
    await openAs('민준', '젠더')
    await confirm('보증금 수령 확인')
    await page.getByText('거래 완료', { exact: true }).waitFor()
    console.log('rental complete')
    await openAs('윤서', '페퍼로니')
    await confirm('송금 완료 표시', 8500)
    await openAs('하늘', '페퍼로니')
    await confirm('입금 확인')
    await click('주문 인증하기')
    await page.locator('dialog input[type=file]').setInputFiles('.tools/receipt.png')
    await page.waitForSelector('dialog img')
    await page.locator('dialog input[type=checkbox]').check()
    await click('확인')
    await click('수령 안내 보내기')
    await page.locator('textarea').fill('정문')
    await click('확인')
    await confirm('음식 수령 완료')
    await openAs('윤서', '페퍼로니')
    await confirm('음식 수령 완료')
    await page.getByText('거래 완료', { exact: true }).waitFor()
    console.log('food complete')
    await page.goto('http://127.0.0.1:4275/#activity')
    for (const width of [320, 390, 768, 820, 1440]) {
      await page.setViewportSize({ width, height: 820 })
      for (const dest of ['홈', '반띵', '대여', '내 활동']) {
        await click(dest)
        await selectedTab(dest)
        await page.waitForTimeout(90)
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
          throw Error('overflow ' + width + dest)
      }
      await page.locator('nav').evaluate(async (bar) => {
        await Promise.all(bar.getAnimations({ subtree: true }).map((animation) => animation.finished))
        const tab = bar.querySelector('[aria-current="page"]').getBoundingClientRect()
        const pill = bar.querySelector('.tab-indicator span').getBoundingClientRect()
        if (Math.abs(tab.x + tab.width / 2 - pill.x - pill.width / 2) > 1)
          throw Error('Misaligned tab indicator at ' + innerWidth)
      })
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await click('홈')
    await selectedTab('홈')
    if (await page.locator('nav').evaluate((bar) => bar.getAnimations({ subtree: true }).length))
      throw Error('Navigation should respect reduced motion')
    console.log('layout OK')
    await page.setViewportSize({ width: 320, height: 640 })
    await click('내 활동')
    await click('설정')
    const actions = page.locator('.account > .account-actions:last-child')
    const logout = actions.getByRole('button', { name: '로그아웃', exact: true })
    await logout.scrollIntoViewIfNeeded()
    const mode = await actions.getByRole('button', { name: /모드로 전환/ }).boundingBox()
    const right = await logout.boundingBox()
    if (await logout.innerText() !== '로그아웃' || right.x < mode.x + mode.width || right.y !== mode.y)
      throw Error('Expected a logout button to the right of the theme switch')
    await logout.click()
    await page.getByRole('button', { name: '인증 코드 받기' }).waitFor()
    console.log('profile actions and logout OK')
  } finally {
    await b.close()
  }
})()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => server.kill())
