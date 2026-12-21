// Disposable identities only. This test never connects to a live project.
const {chromium} = require('playwright-core')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const assert = require('node:assert/strict')
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
const app = require('firebase-admin/app').initializeApp({projectId:'demo-erica-share'})
const db = require('firebase-admin/firestore').getFirestore(app)
const auth = require('firebase-admin/auth').getAuth(app)
const origin = 'http://127.0.0.1:4276'
const server = spawn(process.execPath,['server.mjs'],{env:{...process.env,BACKEND:'web',PORT:'4276'}})
let browser, otpServer
const inbox = new Map()
let clock = Date.now()
async function login(email) {
  const page = await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>{console.error('Page error',e.name);process.exitCode=1})
  await page.route('**/otp-config.js',route=>route.fulfill({
    contentType:'text/javascript',
    body:'export default '+JSON.stringify('http://127.0.0.1:'+otpServer.address().port+'/otp'),
  }))
  await page.goto(origin)
  await page.getByRole('button',{name:'인증 코드 받기'}).waitFor()
  const url = new URL(await auth.generateSignInWithEmailLink(email,{url:origin+'/',handleCodeInApp:true}))
  await page.evaluate(email=>localStorage.setItem('erica.login.email',email),email)
  await page.goto(origin+'/'+url.search)
  await page.waitForSelector('.banners')
  const request = body => page.evaluate(b=>window.ericaWeb.request(b),body)
  const {u} = await request()
  return {page,request,u}
}
async function main(){
  await once(server.stdout,'data')
  const {createOtp,otpHandler}=await import('./functions/otp.mjs')
  const verify=createOtp({
    db, key:crypto.randomUUID(), now:()=>clock,
    send:async(email,code)=>inbox.set(email,code),
    issueLink:email=>auth.generateSignInWithEmailLink(email,{url:origin+'/',handleCodeInApp:true}),
  })
  otpServer=require('node:http').createServer(otpHandler(origin,verify))
  otpServer.listen(0,'127.0.0.1')
  await once(otpServer,'listening')
  browser = await chromium.launch({headless:true,channel:'chrome'})
  const address = crypto.randomUUID()+'@hanyang.ac.kr'
  const a=await login(address), b=await login(crypto.randomUUID()+'@hanyang.ac.kr')
  async function denied(client,parts,value){
    const code=await client.page.evaluate(async ({parts,value})=>{
      const {getFirestore,doc,writeBatch} = await import('/vendor/firebase.js')
      const db=getFirestore(), ref=doc(db,...parts), batch=writeBatch(db)
      if (value) batch.set(ref,value)
      else batch.delete(ref)
      return batch.commit().then(()=>'allowed',e=>e.code)
    },{parts,value})
    assert.equal(code,'permission-denied')
  }
  const base = {action:'create',title:'두 명 피자',items:'피자',category:'피자',body:'나눠요',place:'학교',cap:2,
    at:Date.now()+3600000,end:Date.now()+7200000,subtotal:16000,delivery:0,discount:0,total:16000,
    account:'테스트',price:1000,deposit:0}
  const create = async (kind,client=a) => (await client.request({...base,kind,key:crypto.randomUUID()})).created
  const food=await create('food'), rent=await create('rent'), other=await create('rent',b)
  const party=await create('food',b)
  const stock=(await a.request({...base,action:'listItem',key:crypto.randomUUID(),period:'시간당',
    title:'대여 물건',from:Date.now(),at:Date.now()+86400000,condition:'양호'})).created
  await denied(b,['profiles',a.u],{name:'삭제된 사용자',verified:false,deleted:true})
  await denied(a,['people',b.u])
  await denied(a,['posts',food,'private','data'])
  const go = (client,route) => client.page.goto(origin+'/#'+route)
  await go(b,'detail/'+stock)
  const deal=(await b.request({action:'book',pid:stock,revision:0,at:base.at,end:base.end})).created
  assert.ok(deal)
  for (const [period,price] of [['건당',1000],['하루',2000]]) {
    const item=(await a.request({...base,action:'listItem',key:crypto.randomUUID(),period,
      title:'추가 대여 물건',from:Date.now(),at:Date.now()+3*86400000,condition:'양호'})).created
    await go(b,'detail/'+item)
    const booking=await b.request({action:'book',pid:item,revision:0,at:base.at,end:base.at+86460000})
    assert.equal(booking.posts.find(p=>p.id===booking.created).price,price)
  }
  console.log('Stock booking before deletion OK')
  async function join(client,pid,room){
    await go(client,'detail/'+pid)
    await client.request({action:'join',pid,revision:0})
    await client.request({action:'chat',pid,room,text:'이전 문의'})
  }
  await join(b,food,'')
  await join(b,rent,b.u)
  await join(a,other,a.u)
  await join(a,party,'')
  await go(a,'chat/'+food+'/')
  await a.request({action:'chat',pid:food,room:'',text:'남아 있어야 하는 메시지'})
  await a.request({action:'name',name:'탈퇴전닉네임'})
  await a.request({action:'bankBook',operation:'save',index:-1,bookRevision:0,bank:'은행',number:'12345678',holder:'학교'})
  await assert.rejects(a.request({action:'deleteAccount',uid:b.u,confirm:'삭제'}))
  await assert.rejects(a.request({action:'deleteAccount',uid:a.u,confirm:'취소'}))
  const privateDoc=db.doc('posts/'+food+'/private/data')
  await privateDoc.update({paid:{[b.u]:'sent'}})
  await assert.rejects(a.request({action:'deleteAccount',uid:a.u,confirm:'삭제'}),/송금/)
  assert.equal((await db.doc('profiles/'+a.u).get()).get('verified'),true)
  await privateDoc.update({paid:{}})
  const seeded=db.batch()
  const virtual=db.collection('npcTrades').doc('npc01-test_'+a.u)
  const sample=(await db.doc('posts/'+food).get()).data()
  seeded.set(virtual,{owner:a.u,pid:'npc01-test',
    post:{...sample,id:'npc01-test',npc:true,npcName:'테스트',host:'npc01',members:['npc01',a.u],paid:{},stage:'open',talked:true},
    history:[{pid:'npc01-test',from:a.u,at:Date.now(),room:'',text:'이전 기록'}]})
  for(let i=0;i<30;i++){
    const post=db.collection('posts').doc()
    seeded.set(post,{...sample,stage:'open',id:post.id,members:[a.u]})
    seeded.set(post.collection('private').doc('data'),{paid:{},account:'테스트'})
  }
  await seeded.commit()
  await assert.rejects(a.request({action:'withdrawCode',uid:b.u}),/계정/)
  assert.equal(inbox.size,0)
  // Age only the original authentication, leaving the emulator's new token untouched.
  const previous=await a.page.evaluate(async()=>{
    const {getAuth}=await import('/vendor/firebase.js')
    const user=getAuth().currentUser, read=user.getIdTokenResult.bind(user)
    const previous=(await read()).claims.auth_time
    user.getIdTokenResult=async(...args)=>{
      const result=await read(...args)
      if(result.claims.auth_time===previous) result.claims.auth_time-=600
      return result
    }
    return previous
  })
  await assert.rejects(a.request({action:'deleteAccount',uid:a.u,confirm:'삭제'}),/인증 코드/)
  await a.page.route('**/accounts:delete?*',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}),{times:1})
  await go(a,'settings')
  const button=a.page.getByRole('button',{name:'계정 삭제',exact:true})
  await button.click()
  const sheet=a.page.getByRole('dialog',{name:'계정을 삭제할까요?'})
  await sheet.getByText(address,{exact:true}).waitFor()
  await sheet.getByRole('button',{name:'인증 코드 받기'}).click()
  const digits=sheet.getByPlaceholder('숫자 6자리')
  await digits.waitFor()
  assert.ok(inbox.has(address))
  assert.equal(await sheet.getByPlaceholder('삭제').count(),0)
  assert.ok(await sheet.getByRole('button',{name:/코드 다시 받기/}).isDisabled())
  assert.ok(await sheet.evaluate(el=>el.scrollWidth<=innerWidth))
  const code=inbox.get(address)
  await digits.fill(String((Number(code)+1)%1000000).padStart(6,'0'))
  await sheet.getByRole('button',{name:'인증하기'}).click()
  await sheet.getByText(/코드가 틀렸거나/).waitFor()
  assert.equal(await sheet.getByPlaceholder('삭제').count(),0)
  await digits.fill(code)
  await sheet.getByRole('button',{name:'인증하기'}).click()
  await sheet.getByPlaceholder('삭제').waitFor()
  assert.equal(a.page.url(),origin+'/#settings')
  const refreshed=await a.request({action:'withdrawStatus',uid:a.u})
  assert.equal(refreshed.uid,a.u)
  assert.ok(refreshed.verifiedUntil>previous*1000+240000)
  assert.equal((await db.doc('profiles/'+a.u).get()).get('verified'),true)
  console.log('Inline email authentication, wrong code, refreshed same account and separate confirmation OK')
  await sheet.getByRole('button',{name:'취소'}).click()
  await button.click()
  assert.ok(await sheet.evaluate(el=>el.scrollWidth<=innerWidth))
  await sheet.getByPlaceholder('삭제').fill('삭제')
  await sheet.getByRole('button',{name:'계정 삭제'}).click()
  await a.page.getByRole('button',{name:'계정 삭제 마치기'}).waitFor({timeout:14000})
  await denied(a,['profiles',a.u],{name:'재등록 시도',verified:true})
  await denied(a,['posts',party,'private','data'])
  await a.page.reload()
  await a.page.getByRole('button',{name:'계정 삭제 마치기'}).waitFor()
  await a.page.evaluate(()=>{window.originalNow=Date.now; Date.now=()=>window.originalNow()+300000})
  await a.page.getByRole('button',{name:'인증 코드 받기'}).waitFor()
  await a.page.evaluate(()=>{Date.now=window.originalNow})
  clock+=300000
  inbox.clear()
  await a.page.getByRole('button',{name:'인증 코드 받기'}).click()
  await a.page.getByPlaceholder('숫자 6자리').waitFor()
  await a.page.getByPlaceholder('숫자 6자리').fill(inbox.get(address))
  await a.page.getByRole('button',{name:'인증하기'}).click()
  await a.page.getByRole('button',{name:'계정 삭제 마치기'}).click()
  await a.page.getByRole('button',{name:'인증 코드 받기'}).waitFor().catch(async e=>{
    console.log('Deletion screen:',await a.page.locator('[role=status], [role=alert]').allTextContents())
    throw e
  })
  await assert.rejects(auth.getUser(a.u),{code:'auth/user-not-found'})
  assert.deepEqual((await db.doc('profiles/'+a.u).get()).data(),{name:'삭제된 사용자',deleted:true,verified:false})
  for (const path of ['people/'+a.u,'people/'+a.u+'/private/bankAccounts','posts/'+food+'/private/data'])
    assert.equal((await db.doc(path).get()).exists,false)
  for(const pid of [food,rent]) {
    const p=(await db.doc('posts/'+pid).get()).data()
    assert.ok(p.archived && p.deleted && !p.items && !p.body && !p.place)
  }
  const all=await db.collection('posts').where('host','==',a.u).get()
  assert.equal(all.size,35)
  assert.ok(all.docs.every(row=>row.get('deleted') && !row.get('body')))
  assert.ok((await db.doc('posts/'+stock).get()).get('deleted'))
  assert.deepEqual((await virtual.get()).get('history'),[])
  assert.equal((await db.doc('people/'+a.u+'/private/withdrawal').get()).exists,false)
  const secrets=await db.getAll(...all.docs.map(row=>row.ref.collection('private').doc('data')))
  assert.ok(secrets.every(row=>!row.exists || !row.get('account')))
  assert.equal((await db.doc('posts/'+other).get()).get('stage'),'open')
  assert.deepEqual((await db.doc('posts/'+party).get()).get('members'),[b.u])
  await go(b,'chat/'+party+'/')
  await b.page.locator('.bubble small').filter({hasText:'삭제된 사용자'}).first().waitFor()
  await go(b,'chats')
  await b.page.getByRole('button',{name:/종료된 채팅/}).click()
  await b.page.getByText('삭제된 사용자',{exact:true}).first().waitFor()
  console.log('Account confirmation, protected payments, Auth and private profile cleanup OK')
  for (const [pid,key] of [[food,''],[rent,b.u],[other,a.u]]) {
    await go(b,'chat/'+pid+'/'+key)
    await b.page.getByText('삭제된 사용자',{exact:true}).first().waitFor()
    await b.page.locator('.bubble').first().waitFor()
    assert.equal(await b.page.getByLabel('메시지 입력').count(),0)
    assert.doesNotMatch(await b.page.locator('body').innerText(),/탈퇴전닉네임/)
    if(pid===food) await b.page.getByText('남아 있어야 하는 메시지').waitFor()
  }
  await go(b,'food')
  assert.equal((await b.request()).posts.filter(p=>p.host===a.u&&!p.deleted).length,0)
  await go(b,'chat/'+food+'/')
  const chat=(await b.request()).chats.find(c=>c.pid===food)
  assert.ok(chat.closed)
  await b.request({action:'clearChat',pid:food,room:'',at:chat.at,revision:chat.revision})
  assert.equal((await b.request()).messages.length,0)
  const again=await login(address)
  assert.notEqual(again.u,a.u)
  assert.equal((await again.request()).chats.length,0)
  console.log('Retained read-only chats, masked identity, clear and new registration OK')
}
main().catch(e=>{console.error(e.stack.split('\n').filter(line=>!line.includes('http')).slice(0,10).join('\n'));process.exitCode=1})
  .finally(async()=>{await browser?.close();otpServer?.close();server.kill();await require('firebase-admin/app').deleteApp(app)})
