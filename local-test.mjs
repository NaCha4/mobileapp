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

  // Use a separate browser identity, with real Auth and Firestore emulator rules.
  const guest = await browser.newPage({viewport:{width:360,height:800},locale:'ko-KR'})
  guest.setDefaultTimeout(12000)
  guest.on('pageerror',e=>errors.push(e.message))
  await guest.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'
    ? route.continue() : route.abort())
  const click = name => guest.getByRole('button',{name,exact:true}).click()
  const request = body => guest.evaluate(b=>window.ericaWeb.request(b),body)
  await guest.goto(origin)
  await guest.getByRole('button',{name:'게스트로 로그인'}).waitFor()
  await guest.screenshot({path:'.tools/guest-login.png',animations:'disabled'})
  await click('게스트로 로그인')
  await guest.locator('.fab').waitFor()
  const g = await request()
  assert.equal(g.me.name,'게스트')
  assert.equal(g.me.guest,true)
  assert.equal(g.me.verified,false)
  assert.equal(g.admin,false)
  assert.notEqual(g.u,settings.u)
  await guest.reload()
  await guest.locator('.fab').waitFor()
  assert.equal((await request()).u,g.u)
  await click('내 활동')
  await guest.getByText('게스트',{exact:true}).waitFor()
  await guest.screenshot({path:'.tools/guest-activity.png',animations:'disabled'})
  await click('설정')
  await guest.getByText('계정 정보',{exact:true}).waitFor()
  assert.equal(await guest.getByText('운영 관리').count(),0)
  const ai = await guest.evaluate(()=>window.ericaWeb.askAi({task:'draft',kind:'rent',text:'계산기 대여'}))
  assert.equal(ai.items,'계산기')
  assert.ok((await request()).posts.some(p=>p.npc) || (await db.collection('npcBoard').get()).size>0)
  const listing = await request({action:'listItem',key:crypto.randomUUID(),title:'게스트 우산',
    items:'우산',place:'학교',body:'',category:'생활용품',condition:'양호',period:'건당',
    from:now,at:now+86400000,price:1000,deposit:0})
  assert.ok(listing.created)
  await page.goto(origin+'/#detail/'+listing.created)
  await page.getByText('게스트 우산',{exact:true}).first().waitFor()
  assert.ok((await read()).users[g.u].guest)
  const pid = crypto.randomUUID()
  await page.evaluate(body=>window.ericaWeb.request(body),{action:'create',key:pid,kind:'food',
    title:'게스트와 반띵',body:'',category:'피자',place:'학교',at:now+3600000,items:'피자',
    cap:2,subtotal:6000,delivery:0,discount:0,total:6000,account:'테스트 전용'})
  await guest.goto(origin+'/#detail/'+pid)
  await guest.getByText('게스트와 반띵',{exact:true}).first().waitFor()
  const checkPrivate = () => guest.evaluate(async ({pid,uid})=>{
    const sdk=await import(performance.getEntriesByType('resource').find(r=>r.name.includes('/vendor/firebase.js')).name)
    const db=sdk.getFirestore(), ref=(...path)=>sdk.doc(db,...path)
    const denied=async op=>{try {await op;return false} catch(e){return e.code==='permission-denied'}}
    return Promise.all([
      denied(sdk.getDoc(ref('settings','roles'))),
      denied(sdk.getDoc(ref('people',uid))),
      denied(sdk.getDoc(ref('people',uid,'private','bankAccounts'))),
      denied(sdk.getDoc(ref('posts',pid,'private','data'))),
      denied(sdk.setDoc(ref('profiles',sdk.getAuth().currentUser.uid),{name:'게스트',verified:true})),
    ])
  },{pid,uid:settings.u})
  assert.deepEqual(await checkPrivate(),[true,true,true,true,true])
  await click('파티 참여하기')
  await click('확인')
  await guest.locator('.dock input').fill('같이 주문해요')
  await click('보내기')
  await page.goto(origin+'/#chat/'+pid+'/')
  await page.getByText('같이 주문해요',{exact:true}).first().waitFor()
  assert.equal((await request()).posts.find(p=>p.id===pid).account,'테스트 전용')
  await guest.goto(origin+'/#settings')
  await click('로그아웃')
  await guest.getByRole('dialog').getByRole('button',{name:'취소'}).click()
  assert.equal((await request()).u,g.u)
  await click('로그아웃')
  await guest.getByRole('dialog').getByRole('button',{name:'로그아웃'}).click()
  await click('게스트로 로그인')
  await guest.locator('.fab').waitFor()
  const second=await request()
  assert.notEqual(second.u,g.u)
  assert.equal(second.chats.length,0)
  await guest.goto(origin+'/#settings')
  await click('계정 삭제')
  await guest.getByPlaceholder('삭제',{exact:true}).fill('삭제')
  await guest.getByRole('dialog').getByRole('button',{name:'계정 삭제'}).click()
  await guest.getByRole('button',{name:'게스트로 로그인'}).waitFor()
  assert.equal((await db.doc('profiles/'+second.u).get()).get('deleted'),true)
  assert.deepEqual(errors,[])
  console.log('Guest login, reload, permissions, AI, lending, member chat, payment visibility, logout and withdrawal OK')
} finally {
  await browser?.close()
  server.kill()
  await deleteApp(app)
}
