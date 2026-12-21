// Runs exclusively against Auth + Firestore emulators. Model responses are local fixtures.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { aiHandler } from './functions/ai.mjs'
import { npcAction } from './functions/npc.mjs'
import { mergeNpc } from './public/npc-web.js'
import { lenderIds, lenderSlot, rentalTerms } from './functions/npc-lending.mjs'
import { acceptance, closingLine, nextSlot, npcIds, persona, farewell, rentalLine } from './functions/npc-catalog.mjs'

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080')
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099')
// FieldValue transforms must come from the same Firestore package as the transaction.
const scoped = createRequire(new URL('./functions/index.mjs',import.meta.url))
const { initializeApp, deleteApp } = scoped('firebase-admin/app')
const { getAuth } = scoped('firebase-admin/auth')
const { getFirestore } = scoped('firebase-admin/firestore')
const app = initializeApp({projectId:'demo-erica-share'})
const db = getFirestore(app), auth = getAuth(app)
// The emulator normally grants the Admin SDK more access than ericaAi has.
// Expose only direct document references to NPC transactions, never Query.
const directDb = {
  collection: name => ({ doc: id => db.collection(name).doc(id) }),
  getAll: (...args) => db.getAll(...args),
  runTransaction: callback => db.runTransaction(callback),
}
const server = spawn(process.execPath,['server.mjs'],{
  env:{...process.env,BACKEND:'web',PORT:'4276'},stdio:['ignore','pipe','inherit'],
})
const origin = 'http://127.0.0.1:4276'
const calls = [], errors = []
let holdAcceptance
const api = aiHandler({
  verify:async token => (await auth.verifyIdToken(token)).uid,
  npc:async(uid,b,reply)=>{
    try { return await npcAction(directDb,uid,b,reply) }
    catch(e) { console.log('NPC action failed',b.action,e.name,e.code || e.status); throw e }
  },
  getKey:()=>'', send:async (_,options)=>{
    const request = JSON.parse(options.body)
    calls.push(request)
    const fields = Object.fromEntries(request.text.format.schema.required.map(k=>[k,null]))
    const latest=JSON.parse(request.input).latest
    const reply=latest.includes('후문') ? '거기도 돼ㅋㅋ' : latest.includes('커버') ? '커버도 같이 돌려주세요! ㅎㅎ' : '좋아요!'
    const text = JSON.stringify({...fields,reply,offer:true,declined:false})
    return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})}
  },
})
const task = (action, extra) => ({task:'npc',action,...extra})
const button = (page,name) => page.getByRole('button',{name,exact:true})
const read = page => page.evaluate(()=>window.ericaWeb.request())
let browser
async function member(n) {
  const page = await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.name))
  await page.route('**/npc',async route=>{
    const req = route.request(), headers = await req.allHeaders()
    if (holdAcceptance && req.postDataJSON().action === 'accept') await holdAcceptance
    await api({method:'POST',body:req.postDataJSON(),is:()=>true,
      get:k=>k==='origin'?'https://ericashare.site':headers[k]}, {
      set(){},sendStatus:status=>route.fulfill({status,body:''}),
      json:json=>route.fulfill({json}),
    })
  })
  const email = 'npc-test-' + n + '-' + Date.now() + '@hanyang.ac.kr'
  const link = new URL(await auth.generateSignInWithEmailLink(email,{url:origin+'/',handleCodeInApp:true}))
  link.host='127.0.0.1:4276'
  link.pathname='/'
  await page.goto(link.href)
  await page.getByPlaceholder('id@hanyang.ac.kr').fill(email)
  await button(page,'인증 완료').click()
  await button(page,'시작하기').click()
  await page.locator('.banners').waitFor()
  return page
}
async function join(page,pid) {
  await page.goto(origin+'/#detail/'+pid)
  await button(page,'채팅하기').waitFor()
  assert.doesNotMatch(await page.locator('main').innerText(),/AI|모의|자동 응답/)
  await button(page,'채팅하기').click()
  await page.getByLabel('메시지 입력').waitFor()
  assert.equal(await page.getByRole('dialog').count(),0)
  await page.getByText('대화를 시작해 보세요').waitFor()
  assert.equal(await page.locator('.bubble').count(),0)
  assert.equal(await page.locator('.npc-typing').count(),0)
  assert.doesNotMatch(await page.locator('body').innerText(),/AI|모의|자동 응답/)
}
async function chat(page, text='이 조건으로 거래할게요.') {
  await page.getByLabel('메시지 입력').fill(text)
  await button(page,'보내기').click()
  await button(page,'거래 수락').waitFor()
}
async function step(page,label) {
  await button(page,label).click()
  const dialog=page.getByRole('dialog')
  await button(dialog,label==='거래 수락'?label:'확인').click()
  await dialog.waitFor({state:'hidden'})
}
async function checkNonPaymentFlow(page, uid, pid, stage, next) {
  await button(page,next).waitFor()
  const doc = (await db.doc('npcTrades/'+pid+'_'+uid).get()).data()
  assert.equal(doc.post.stage,stage)
  assert.deepEqual(doc.post.paid,{})
  assert.ok(!doc.history.some(m=>/입금|송금|결제|보증금 반환/.test(m.text)))
  for (const action of ['sent','received','deposit'])
    await assert.rejects(npcAction(directDb,uid,task(action,{pid,revision:doc.post.revision})),{status:400})
  await button(page,'거래 진행').click()
  const progress=page.getByRole('list',{name:'거래 단계'})
  await progress.waitFor()
  assert.doesNotMatch(await progress.innerText(),/입금|송금|결제|보증금/)
  await button(page,'접기').click()
  const chat=page.url()
  for (const screen of ['home','activity']) {
    await page.goto(origin+'/#'+screen)
    await page.getByRole('button',{name:new RegExp(next)}).waitFor()
    assert.doesNotMatch(await page.locator('main').innerText(),/입금 대기|모의 (입금|송금|결제|보증금)/)
  }
  await page.goto(chat)
  await page.getByLabel('메시지 입력').waitFor()
}
try {
  await once(server.stdout,'data')
  await npcAction(db,'test',task('sync'))
  const board = async () => (await db.collection('npcBoard').get()).docs.map(d=>d.get('post'))
  const posts = await board()
  assert.equal(posts.length,30)
  assert.equal(new Set(posts.map(p=>p.host)).size,30)
  assert.equal(new Set(posts.map(p=>p.npcName)).size,30)
  for (const p of posts.filter(p=>!p.npcLender)) {
    const before = Object.freeze({...p,npcName:'이전 이름'})
    const last = {...before,id:'previous',stage:'closed'}
    const saved = {...before,id:'saved',stage:'done'}
    const state = {viewRoute:'chat/saved',users:{viewer:{likes:['previous'],chatReads:{}}},
      posts:[],messages:[],previews:[]}
    mergeNpc(state,'viewer',[{post:before,last}],[{owner:'viewer',pid:'saved',post:saved,history:[{text:'안녕'}],seen:0}])
    assert.equal(state.users[p.host].name,p.npcName)
    assert.deepEqual(state.posts.map(x=>x.npcName),[p.npcName,p.npcName,p.npcName])
    assert.equal(state.messages[0].text,'안녕')
  }
  console.log('Distinct NPC nicknames on current, liked and saved posts OK')
  assert.equal(posts.filter(p=>p.npcLender && p.lend).length,6)
  assert.equal(posts.filter(p=>p.kind==='food').length,14)
  for (const cap of [3,4]) assert.equal(posts.filter(p=>p.kind==='food' && p.cap===cap).length,2)
  assert.equal(new Set(npcIds.map(closingLine)).size,24)
  assert.ok(npcIds.every(id=>closingLine(id)?.length))
  assert.equal(new Set(npcIds.map(acceptance)).size,24)
  assert.ok(npcIds.every(id=>acceptance(id)?.length))
  assert.equal(new Set(npcIds.map(persona)).size,24)
  for (const stage of ['done','cancel']) assert.equal(new Set(npcIds.map(id=>farewell(id,stage))).size,24)
  for (const stage of ['terms','using','return']) {
    const hosts=npcIds.slice(10,20)
    assert.equal(new Set(hosts.map(id=>rentalLine(id,stage))).size,10)
    assert.ok(hosts.every(id=>rentalLine(id,'terms',2500).includes('2,500원')))
  }
  const catalog = new Set()
  for (const host of npcIds) {
    let slot
    for (let round=1;round<=3;round++) {
      slot=nextSlot(host,Date.now(),slot)
      catalog.add(slot.post.title)
      assert.ok(slot.post.price>0 && slot.post.items && slot.post.photo)
      const p = slot.post
      if (p.kind==='food') assert.equal(p.price*p.cap,p.subtotal+p.delivery-p.discount)
      if (p.host==='npc27') {
        assert.match(p.items,/엽기떡볶이/)
        assert.match(p.title+p.body,/엽떡/)
        assert.equal(p.photo,'tteokbokki')
      }
    }
  }
  assert.equal(catalog.size,72)
  for (const host of lenderIds) {
    let slot
    for (let i=0;i<3;i++) {
      slot=lenderSlot(host,Date.now(),slot)
      catalog.add(slot.post.title)
      assert.ok(slot.post.items && slot.post.period && slot.post.body)
    }
  }
  assert.equal(catalog.size,90)
  console.log('NPC voices and 90 non-overlapping listings OK')
  const food=posts[0], rent=posts[10]
  browser=await chromium.launch({headless:true, channel:'chrome'})
  const [a,b] = await Promise.all([member(1),member(2)])
  const ua=(await read(a)).u, ub=(await read(b)).u
  assert.equal((await read(a)).posts.filter(p=>p.npc).length,30)
  await Promise.all([join(a,food.id),join(b,food.id)])
  const index = host => db.doc('npcBoard/'+host+'/private/rooms')
  assert.deepEqual((await index(food.host).get()).get('owners'),[])
  assert.equal((await db.collection('npcTrades').get()).size,0)
  await a.goto(origin+'/#chats')
  await a.getByText('진행 중인 채팅이 없어요').waitFor()
  await join(a,food.id)
  const publicBoard = JSON.stringify((await db.doc('npcBoard/'+food.host).get()).data())
  assert.ok(!publicBoard.includes(ua) && !publicBoard.includes(ub))
  assert.equal(calls.length,0)
  assert.equal((await board())[0].id,food.id)
  const bid=food.id+'_'+ub
  await a.evaluate(async id=>{
    const {getFirestore,doc,collection,query,where,getDocs,writeBatch}=await import('/vendor/firebase.js')
    const db=getFirestore()
    const denied=async f=>{try{await f()}catch(e){if(e.code==='permission-denied')return}throw Error('NPC access control failed')}
    await denied(()=>getDocs(query(collection(db,'npcTrades'),where('owner','==',id.split('_').slice(1).join('_')))))
    await denied(()=>getDocs(collection(db,'npcBoard/npc01/private')))
    for(const path of ['npcBoard/npc01','npcTrades/'+id,'npcBoard/npc01/private/rooms'])
      await denied(()=>writeBatch(db).set(doc(db,path),{stage:'done'}).commit())
  },bid)
  await assert.rejects(npcAction(db,ua,task('accept',{pid:food.id,revision:1})),{status:403})
  await Promise.all([chat(a,'ㅇㅋ 근데 학관 정문 말고 후문도 ㄱㄴ?'),chat(b)])
  assert.deepEqual(new Set((await index(food.host).get()).get('owners')),new Set([ua,ub]))
  assert.ok(calls.every(c=>JSON.parse(c.input).history.length===0))
  assert.ok(calls.every(c=>JSON.parse(c.input).name===food.npcName))
  const firstRoom=(await db.doc('npcTrades/'+food.id+'_'+ua).get()).data()
  assert.deepEqual(firstRoom.history.map(m=>m.from),[ua,food.host])
  assert.equal(await a.getByLabel('첫 메시지 예시').count(),0)
  await a.reload()
  await a.getByText('학생회관 후문에서 보자!',{exact:true}).waitFor()
  assert.equal(await a.locator('.bubble').count(),2)
  console.log('No join on open, user-first chat and reload OK')
  await button(a,'거래 조건').click()
  await a.locator('.npc-progress').getByText(/학생회관 후문/).waitFor()
  await button(a,'접기').click()
  assert.equal(calls.length,2)
  assert.ok(calls.every(c=>c.model==='gpt-6-luna' && c.store===false && !c.input.includes(ua) && !c.input.includes(ub)))
  assert.equal((await board())[0].id,food.id)
  console.log('NPC shared listings, owner-only rooms and no closure on inquiry OK')
  let release
  holdAcceptance=new Promise(resolve=>{release=resolve})
  await button(a,'거래 수락').click()
  const confirm=a.getByRole('dialog')
  await confirm.getByText(/학생회관 후문/).waitFor()
  await button(confirm,'거래 수락').click()
  try {
    await button(confirm,'거래 확정 중…').waitFor()
    assert.ok(await button(confirm,'거래 확정 중…').isDisabled())
  } finally {release();holdAcceptance=null}
  await confirm.waitFor({state:'hidden'})
  await b.getByText(closingLine(food.host),{exact:true}).waitFor()
  await b.getByText('모집이 마감됐어요.').waitFor()
  assert.equal(await b.getByLabel('메시지 입력').count(),0)
  const closedUrl = b.url()
  await button(b,'대화 삭제').click()
  await button(b.getByRole('dialog'),'삭제').click()
  await b.getByLabel('채팅 검색').waitFor()
  await b.goto(closedUrl)
  await b.getByText('이전 대화를 삭제했어요').waitFor()
  assert.equal(await b.locator('.bubble').count(),0)
  assert.ok((await db.doc('npcTrades/'+food.id+'_'+ub).get()).get('history').length)
  console.log('Closed NPC chat cleared without changing the trade OK')
  assert.notEqual((await board())[0].id,food.id)
  assert.deepEqual((await index(food.host).get()).get('owners'),[])
  assert.equal((await read(a)).posts.find(p=>p.id===food.id).place,'학생회관 후문')
  await checkNonPaymentFlow(a,ua,food.id,'pickup','음식 수령 확인')
  await step(a,'음식 수령 확인')
  await button(a,'후기 남기기').waitFor()
  assert.equal(calls.length,2)
  console.log('NPC private closing reply, single replacement and food completion OK')
  await join(a,rent.id)
  await chat(a)
  const bar=a.locator('.chat-deal')
  assert.ok((await bar.boundingBox()).height<140)
  await button(a,'보증금 5,000원').click()
  await button(a,'조건 제안').click()
  const sheet=a.getByRole('dialog')
  assert.equal(await sheet.getByText(/계좌/).count(),0)
  await sheet.getByLabel('대여료',{exact:true}).fill('4000')
  await button(sheet,'조건 보내기').click()
  await a.getByText(/2,500원에 가능/).waitFor()
  await bar.getByText(/협의가 2,500원/).waitFor()
  await bar.getByText(/기존 대여료 2,000원/).waitFor()
  await button(a,'접기').click()
  await a.setViewportSize({width:320,height:640})
  assert.ok((await bar.boundingBox()).height<140)
  assert.ok(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await a.goto(origin+'/#activity')
  await a.locator('.row').filter({hasText:rent.title}).getByText('협의가').waitFor()
  await a.goto(origin+'/#detail/'+rent.id)
  await a.getByText('7,500원',{exact:true}).waitFor()
  assert.equal(await button(a,'차단').count(),1)
  await button(a,'거래 채팅').click()
  await a.getByLabel('메시지 입력').waitFor()
  console.log('NPC compact header, agreed price, single block button and busy state OK')
  // Simulate a production negotiation that predates the private index.
  await index(rent.host).delete()
  await step(a,'거래 수락')
  await checkNonPaymentFlow(a,ua,rent.id,'handoff','물품 전달 확인')
  for (const label of ['물품 전달 확인','반납 요청','반납 확인']) await step(a,label)
  await button(a,'후기 남기기').waitFor()
  await a.reload()
  await button(a,'후기 남기기').waitFor()
  assert.equal(calls.length,3)
  assert.equal((await read(a)).posts.filter(p=>p.npc && p.stage==='done').length,2)
  assert.deepEqual(errors,[])
  console.log('NPC counteroffer, direct handoff and return without payment steps, reload OK')
  const id=posts[2].id
  const action=(u,a,rev,extra={})=>npcAction(directDb,u,task(a,{pid:id,revision:rev,...extra}),async()=>({text:'좋아요',ready:true}))
  for (const u of [ua,ub]) {
    await action(u,'join',0)
    await action(u,'chat',1,{text:'거래할게요'})
  }
  await action('third','join',0)
  const race=await Promise.allSettled([action(ua,'accept',2),action(ub,'accept',2)])
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(race.find(r=>r.status==='rejected').reason.status,409)
  assert.equal((await db.doc('npcBoard/npc03').get()).get('round'),2)
  const rooms = await db.collection('npcTrades').where('pid','==',id).get()
  const accepted = rooms.docs.find(d=>d.get('post.stage')==='pickup').get('history').at(-1)
  assert.equal(accepted.text,acceptance('npc03'))
  assert.ok(accepted.translation)
  const lost = rooms.docs.map(d=>d.data()).filter(d=>d.post.lost)
  assert.equal(lost.length,2)
  for (const room of lost) {
    assert.equal(room.post.stage,'cancel')
    if (room.owner==='third') {
      assert.equal(room.history.length,0)
      continue
    }
    assert.equal(room.history.filter(m=>m.text===closingLine('npc03')).length,1)
    assert.ok(room.history.at(-1).translation)
    assert.ok(!room.post.suggestion)
  }
  console.log('NPC concurrent acceptance exactly once OK')
  const again = (await board())[2].id
  for (const [revision,action] of ['join','chat','accept'].entries())
    await npcAction(db,ua,task(action,{pid:again,revision,...(action==='chat'?{text:'거래할게요'}:{})}),async()=>({text:'좋아요',ready:true}))
  assert.equal((await db.doc('npcBoard/npc03').get()).get('round'),3)
  assert.equal((await board()).length,30)
  console.log('NPC repeat listing, no unsolicited close and private replies OK')

  const stock = posts.find(p=>p.npcLender)
  const listing = async () => (await db.doc('npcBoard/'+stock.host).get()).get('post')
  await a.goto(origin+'/#rent')
  await a.getByText('빌려드려요',{exact:true}).first().click()
  assert.deepEqual(await a.locator('.row .lend-tag').allTextContents(),Array(6).fill('빌려드려요'))
  await a.locator('.row').filter({hasText:stock.title}).locator('button').first().click()
  await a.locator('.stock-detail h2').filter({hasText:stock.title}).waitFor()
  assert.doesNotMatch(await a.locator('body').innerText(),/NPC|대여 체험|실제 물건 전달이나 결제/)
  assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await step(a,'빌리고 싶어요')
  await button(a,'거래 수락').waitFor()
  const booking = (await read(a)).posts.find(p=>p.listingId===stock.id)
  assert.equal(await a.locator('header h1').innerText(),stock.npcName)
  assert.ok(booking.booking && !booking.lend)
  assert.ok(a.url().endsWith('/'+booking.id+'/'+ua))
  assert.equal(booking.price,500)
  await a.reload()
  await button(a,'거래 수락').waitFor()
  await a.getByLabel('메시지 입력').fill('커버도 같이 반납하면 될까요?')
  await button(a,'보내기').click()
  await a.locator('.bubble').last().getByText('커버도 같이 돌려주세요!').waitFor()
  await button(a,'보증금 3,000원').click()
  await button(a,'조건 제안').click()
  const form=a.getByRole('dialog')
  await button(form,'3시간').click()
  await form.getByText(/예상 대여료 1,500원/).waitFor()
  assert.doesNotMatch(await form.innerText(),/NPC|체험용/)
  await button(form,'조건 보내기').click()
  await form.waitFor({state:'hidden'})
  await a.getByText(/변경한 조건으로/).waitFor()
  await step(a,'거래 수락')
  await button(a,'물품 수령 확인').waitFor()
  assert.equal((await listing()).slots.length,1)
  assert.equal((await read(b)).posts.some(p=>p.id===booking.id),false)
  await a.goto(origin+'/#detail/'+stock.id)
  await button(a,'거래 채팅 열기').click()
  for (const label of ['물품 수령 확인','반납하기','반납 완료 확인']) await step(a,label)
  await button(a,'후기 남기기').waitFor()
  assert.deepEqual((await listing()).slots,[])
  const done=(await read(a)).posts.find(p=>p.id===booking.id)
  assert.equal(done.price,1500)
  assert.equal(done.stage,'done')
  assert.deepEqual(done.paid,{})
  await npcAction(directDb,ua,task('review',{pid:done.id,revision:done.revision,stars:5,text:'감사해요'}))
  await a.goto(origin+'/#profile/'+stock.host)
  const openReviews = button(a,'받은 거래 후기')
  await openReviews.waitFor()
  assert.doesNotMatch(await a.locator('main').innerText(),/예시 후기/)
  await openReviews.click()
  const authors = a.locator('.review b')
  await authors.nth(3).waitFor()
  const names = await authors.allTextContents()
  assert.equal(names[0],(await read(a)).users[ua].name)
  assert.equal(names.length,4)
  assert.equal(new Set(names.slice(1)).size,3)
  assert.ok(names.every(name=>name.trim() && name!=='예시 후기'))
  await a.reload()
  await authors.nth(3).waitFor()
  assert.deepEqual(await authors.allTextContents(),names)
  console.log('Stable virtual review nicknames and actual member attribution OK')
  assert.deepEqual(errors,[])
  console.log('NPC lender mobile application, reload, date adjustment, receipt, return, review OK')

  const at = Date.now()+3600000, end = at+3600000
  const request={pid:stock.id,revision:0,at,end}
  const book = (uid,extra={})=>npcAction(directDb,uid,task('book',{...request,...extra})).then(x=>x.deal)
  const advance = (d,action,extra={})=>npcAction(directDb,d.owner,task(action,{pid:d.pid,revision:d.post.revision,...extra})).then(x=>x.deal)
  await assert.rejects(book(ua,{price:1}),{status:400})
  await db.doc('people/blocked-test').set({blocked:[stock.host]})
  await assert.rejects(book('blocked-test'),{status:403})
  await assert.rejects(book(ua,{end:stock.at+1}),{status:409})
  await assert.rejects(npcAction(directDb,ua,task('join',{pid:stock.id,revision:0})),{status:400})
  const both=await Promise.all([book(ua),book(ub)])
  assert.notEqual(both[0].pid,done.id)
  assert.equal((await book(ua)).pid,both[0].pid)
  await assert.rejects(advance(both[0],'terms',{...rentalTerms(stock,request),deposit:0}),{status:400})
  await assert.rejects(advance({...both[0],owner:ub},'accept'),{status:403})
  await assert.rejects(advance(both[0],'sent'),{status:400})
  const concurrent=await Promise.allSettled(both.map(d=>advance(d,'accept')))
  assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(concurrent.find(x=>x.status==='rejected').reason.status,409)
  const winner=concurrent.find(x=>x.value).value
  const loser=both.find(d=>d.owner!==winner.owner)
  await assert.rejects(book('third'),{status:409})
  const adjacent=await advance(loser,'terms',rentalTerms(stock,{at:end,end:end+3600000}))
  const second=await advance(adjacent,'accept')
  const reserved=await listing()
  assert.equal(reserved.slots.length,2)
  for (const d of both) for (const k of [d.owner,d.pid]) assert.ok(!JSON.stringify(reserved).includes(k))
  await advance(winner,'cancel')
  assert.deepEqual((await listing()).slots,[reserved.slots[1]])
  await advance(second,'cancel')
  assert.deepEqual((await listing()).slots,[])
  console.log('NPC rebooking, ownership, price checks, competing and adjacent reservations, cancellation OK')
  const active = await advance(await book(ua),'accept')
  await a.goto(origin+'/#chat/'+active.pid+'/'+ua)
  await button(a,'물품 수령 확인').waitFor()
  await button(a,'대화 삭제').click()
  await button(a.getByRole('dialog'),'삭제').click()
  await a.getByLabel('채팅 검색').waitFor()
  assert.deepEqual((await listing()).slots,[])
  assert.equal((await db.doc('npcTrades/'+active.pid+'_'+ua).get()).get('post.stage'),'cancel')
  await a.reload()
  await a.getByLabel('채팅 검색').waitFor()
  assert.equal((await read(a)).chats.find(c=>c.pid===active.pid).last,undefined)
  console.log('Deleting an active NPC chat closes the deal and releases only its reservation OK')

  const c = await member(3)
  await c.goto(origin+'/#food')
  const search = c.getByLabel('음식, 물건, 장소 검색')
  for (const cap of [3,4]) {
    await search.fill(cap+'인')
    const rows = c.locator('.row').filter({hasText:(cap-1)+'/'+cap+'명'})
    await rows.nth(1).waitFor()
    assert.equal(await rows.count(),2)
  }
  await search.fill('엽떡')
  const tteok = posts.find(p=>p.host==='npc27')
  await c.getByText(tteok.title,{exact:true}).click()
  await c.getByText('2/3명',{exact:true}).waitFor()
  await c.waitForFunction(()=>document.querySelector('.cover img')?.naturalWidth > 0)
  await button(c,'채팅하기').click()
  await chat(c)
  assert.equal(JSON.parse(calls.at(-1).input).cap,3)
  await step(c,'거래 수락')
  await button(c,'음식 수령 확인').waitFor()
  await c.goto(origin+'/#detail/'+tteok.id)
  await c.getByText('3/3명',{exact:true}).waitFor()
  const next = (await board()).find(p=>p.host===tteok.host)
  assert.notEqual(next.title,tteok.title)
  assert.equal(next.cap,3)
  assert.deepEqual(errors,[])
  console.log('NPC group search, thumbnail, last seat and replacement OK')
} finally {
  await browser?.close()
  server.kill()
  await deleteApp(app)
}
