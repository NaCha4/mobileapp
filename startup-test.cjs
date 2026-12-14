// Local static app with simulated authenticated snapshots. No live Firebase calls.
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const origin = 'http://127.0.0.1:5488/'
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, BACKEND: 'sqlite', MODE: 'demo', PORT: '5488', DB: ':memory:' },
  stdio: ['ignore', 'pipe', 'inherit'],
})

;(async () => {
  await once(server.stdout, 'data')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 760 }, locale: 'ko-KR' })
    page.setDefaultTimeout(8000)
    const errors = [], modules = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => {
      const url = route.request().url()
      if (!url.startsWith(origin)) return route.abort()
      if (url.endsWith('.jsx')) modules.push(new URL(url).pathname)
      if (url.endsWith('/editor.jsx') && modules.filter(n => n === '/editor.jsx').length === 1)
        return route.abort()
      return route.continue()
    })
    await page.addInitScript(() => {
      let state
      window.tabMoves = []
      const animate = Element.prototype.animate
      Element.prototype.animate = function (frames, options) {
        const motion = animate.call(this, frames, options)
        if (this.matches('main')) window.tabMoves.push([frames[0].transform, options.duration])
        return motion
      }
      window.reads = 0
      window.ericaWeb = {
        async request() {
          window.reads++
          if (window.holdTab) await window.holdTab
          if (!state) {
            state = await (await fetch('/api')).json()
            const sample = state.posts.find(p => p.kind === 'food' && p.stage === 'open')
            const rental = state.posts.find(p => p.kind === 'rent' && p.stage === 'open')
            state.posts = Array.from({ length: 60 }, (_, i) => ({
              ...sample, title: 'sample-' + i, id: 'food-' + i, created: i, at: Date.now() + 3600000,
            }))
            state.posts.push(...Array.from({ length: 12 }, (_, i) => ({
              ...rental, title: 'sample-rent-' + i, id: 'rent-' + i, created: i, at: Date.now() + 3600000,
            })))
          }
          return { ...state, viewRoute: location.hash.slice(1) || 'home' }
        },
      }
    })
    await page.goto(origin)
    await page.locator('.banners').waitFor()
    assert.deepEqual([...modules].sort(), ['/common.jsx','/core.jsx','/feed.jsx','/login.jsx','/ux.jsx'])
    // X is a one-letter Lucide name. A missing entry renders the generic circle.
    await page.getByRole('button', { name: '글쓰기', exact: true }).click()
    const close = page.getByRole('dialog').getByRole('button', { name: '닫기', exact: true })
    await close.waitFor()
    assert.equal(await close.locator('svg circle').count(), 0)
    assert.equal(await close.locator('svg path').count(), 2)
    await close.click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(() => {
      window.holdTab = new Promise(resolve => { window.resumeTab = resolve })
      window.indicator = document.querySelector('.tab-indicator')
      window.indicator.addEventListener('transitionrun', e => {
        if (e.target === window.indicator && e.propertyName === 'transform') window.slid = true
      })
    })
    await page.getByRole('navigation').getByRole('button', { name: '반띵' }).click()
    await page.locator('.skeleton').waitFor()
    await page.waitForFunction(() => window.slid)
    assert.deepEqual(await page.evaluate(() => window.tabMoves), [])
    await page.evaluate(() => window.resumeTab())
    const rows = page.locator('.row h3')
    await rows.first().waitFor()
    assert.ok(await page.evaluate(() => window.indicator === document.querySelector('.tab-indicator')))
    const moves = () => page.evaluate(() => window.tabMoves)
    const tab = async name => {
      await page.getByRole('navigation').getByRole('button', { name }).click()
      await page.getByRole('heading', { name: name === '대여' ? '물품 대여' : '음식 반띵' }).waitFor()
      await page.getByRole('searchbox').waitFor()
    }
    assert.deepEqual(await moves(), [['translateX(12px)', 180]])
    async function checkShortcut(kind, motion) {
      const shortcut = page.locator('header').getByRole('button', { name: '검색', exact: true })
      const input = page.getByRole('searchbox')
      assert.equal(await shortcut.count(), 0)
      await input.fill('sample')
      await input.press('Enter')
      await page.evaluate(() => scrollTo(0, 24))
      await page.waitForFunction(() => document.querySelector('.search').getBoundingClientRect().top <
        document.querySelector('header').getBoundingClientRect().bottom)
      assert.equal(await shortcut.count(), 0)
      await page.evaluate(() => scrollTo(0, 180))
      await shortcut.waitFor()
      assert.equal(await shortcut.evaluate(el => getComputedStyle(el).transitionDuration !== '0s'), motion)
      await shortcut.click()
      await page.waitForFunction(() => scrollY === 0)
      await shortcut.waitFor({ state: 'hidden' })
      assert.equal(new URL(page.url()).hash, '#' + kind)
      assert.equal(await input.inputValue(), 'sample')
      assert.ok(await input.evaluate(el => el === document.activeElement))
      await input.fill('')
    }
    await checkShortcut('food', true)
    await tab('대여')
    await tab('반띵')
    await tab('반띵')
    assert.deepEqual(await moves(), [
      ['translateX(12px)', 180], ['translateX(12px)', 180], ['translateX(-12px)', 180],
    ])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await tab('대여')
    await checkShortcut('rent', false)
    console.log('Scroll-aware search, focus, query preservation and reduced motion OK')
    await tab('반띵')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    assert.equal((await moves()).length, 3)
    console.log('Tab motion after delayed data, direction, same tab and reduced motion OK')
    assert.equal(await rows.count(), 24)
    await page.locator('button').filter({ hasText: '더 보기' }).scrollIntoViewIfNeeded()
    await rows.nth(47).waitFor()
    await page.getByRole('searchbox').fill('sample-0')
    assert.equal(await rows.count(), 1)
    await page.goto(origin + '#new/food')
    await page.getByRole('button', { name: '다시 시도' }).click()
    await page.locator('.upload').waitFor()
    await page.goto(origin + '#home')
    await page.locator('.banners').waitFor()
    assert.equal(modules.filter(n => n === '/feed.jsx').length, 1)
    assert.equal(modules.filter(n => n === '/editor.jsx').length, 2)
    const before = await page.evaluate(() => window.reads)
    await page.waitForTimeout(4200)
    assert.equal(await page.evaluate(() => window.reads), before)
    await page.evaluate(() => dispatchEvent(new Event('firebase-data')))
    await page.waitForFunction(n => window.reads > n, before)
    assert.equal((await moves()).length, 3)
    assert.deepEqual(errors, [])
    console.log('On-demand JSX, retry, scrolling, search, cached views and live refresh OK')
  } finally {
    await browser.close()
  }
})().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => server.kill())
