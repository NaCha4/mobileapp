// Exercise the actual loopback endpoints with no mail, model key or production project.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080')
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099')
const app = initializeApp({projectId:'demo-erica-share'})
const db = getFirestore(app)
const server = spawn(process.execPath,['server.mjs'], {
  env:{...process.env, BACKEND:'local', PORT:'0', ERICA_LOCAL_OPENAI_API_KEY:''},
  stdio:['ignore','pipe','inherit'],
})
let browser
try {
  const origin = String((await Promise.race([
    once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Local server failed')}),
  ]))[0]).trim()
  for (const endpoint of ['/otp','/ai']) {
    const response = await fetch(origin+endpoint,{
      method:'POST', headers:{Origin:'https://example.org','Content-Type':'application/json'},body:'{}',
    })
    assert.equal(response.status,403)
  }
  browser = await chromium.launch({channel:'chrome',headless:true})
  const page = await browser.newPage({viewport:{width:375,height:760}})
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>{
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    errors.push(url.hostname)
    return route.abort()
  })
  await page.goto(origin)
  const id = 'local'+Date.now()
  await page.getByPlaceholder('id@hanyang.ac.kr').fill(id+'@hanyang.ac.kr')
  await page.getByRole('button',{name:'인증 코드 받기'}).click()
  const hint = await page.getByText(/^데모 코드 [0-9]{6}$/).innerText()
  await page.getByPlaceholder('숫자 6자리').fill(hint.slice(-6))
  await page.getByRole('button',{name:'인증하기'}).click()
  await page.getByText('로컬 테스트 · 예시 응답을 사용해요.',{exact:true}).waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  const draft = await page.evaluate(()=>window.ericaWeb.askAi({task:'draft',kind:'rent',text:'계산기 대여'}))
  assert.equal(draft.items,'계산기')
  await page.waitForFunction(async()=> (await window.ericaWeb.request()).posts.some(p=>p.npc))
  console.log('Local OTP, authenticated AI and NPC board OK')

  const now = Date.now()
  const batch = db.batch()
  batch.set(db.doc('profiles/'+id),{name:'테스트 작성자',verified:true})
  for (let i=0;i<32;i++) {
    const pid = id+'-'+i
    batch.set(db.doc('posts/'+pid),{id:pid,host:id,kind:'food',title:pid,photo:'pizza',category:'피자',
      at:now+3600000,created:now+i,stage:'open',place:'학교',items:'피자',body:'',members:[id],offers:[],
      reviews:[],checks:[],revision:0,cap:2,price:3000,subtotal:6000,delivery:0,discount:0})
  }
  await batch.commit()
  const read = ()=>page.evaluate(()=>window.ericaWeb.request())
  await page.goto(origin+'/#food')
  await page.getByRole('searchbox').fill(id)
  await page.getByText(id+'-31',{exact:true}).waitFor()
  const first = await read()
  assert.equal(first.browseIds.length,24)
  assert.equal(first.hasMorePosts,true)
  assert.equal(first.users[id],undefined)
  assert.ok(!first.posts.some(p=>p.id===id+'-0'))
  await page.getByRole('button',{name:'더 보기',exact:true}).scrollIntoViewIfNeeded()
  await page.getByText(id+'-0',{exact:true}).waitFor()
  const more = await read()
  assert.equal(more.posts.filter(p=>p.host===id).length,32)
  assert.equal(new Set(more.browseIds).size,more.browseIds.length)
  await page.goto(origin+'/#detail/'+id+'-0')
  await page.getByText('테스트 작성자',{exact:true}).waitFor()
  await page.goto(origin+'/#settings')
  await page.getByRole('heading',{name:'설정',exact:true}).waitFor()
  const settings = await read()
  assert.equal(settings.users[id],undefined)
  assert.ok(!settings.posts.some(p=>p.host===id))
  assert.deepEqual(errors,[])
  console.log('Paged listings, focused profile and subscription cleanup OK')
} finally {
  await browser?.close()
  server.kill()
  await deleteApp(app)
}
