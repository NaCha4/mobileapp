const assert = require('node:assert/strict')
module.exports = async (a,b,c,origin) => {
  const now = Math.ceil(Date.now()/60000)*60000
  const row = { title:'카메라', items:'카메라', place:'학술정보관', category:'촬영장비',
    image:await a.page.evaluate(()=>document.createElement('canvas').toDataURL('image/jpeg')),
    price:1000, deposit:5000, period:'시간당', condition:'양호', from:now, at:now+86400000, body:'' }
  const one = async (client,id) => (await client.request()).posts.find(p=>p.id===id)
  const wait = async (client,id,rev=0) => client.page.waitForFunction(async ([id,rev]) =>
    (await window.ericaWeb.request()).posts.find(x=>x.id===id)?.revision>=rev, [id,rev])
  const open = async (client,id) => {
    await client.page.goto(origin+'/#detail/'+id)
    await wait(client,id)
  }
  const action = async (client,pid,action,fields={}) => {
    const {revision}=await one(client,pid)
    return client.request({action,pid,revision,...fields})
  }
  const stock=(await a.request({...row,action:'listItem',key:crypto.randomUUID()})).created
  for(const x of [a,b,c]) await open(x,stock)
  await action(a,stock,'pauseItem')
  await wait(b,stock,1)
  const dates={at:now+3600000,end:now+9000000}
  await assert.rejects(()=>action(b,stock,'book',dates))
  await action(a,stock,'pauseItem')
  await action(a,stock,'editItem',{...row,body:'충전기 포함'})
  await Promise.all([b,c].map(x=>wait(x,stock,3)))
  const borrow = async x=>(await action(x,stock,'book',dates)).created
  const first=await borrow(b), second=await borrow(c)
  assert.equal((await one(b,first)).price,2000)
  assert.equal(await one(c,first),undefined)
  await assert.rejects(()=>borrow(b))
  const terms={...dates,items:row.items,place:row.place,price:0,deposit:0}
  for(const [x,id] of [[b,first],[c,second]]) {
    await open(a,id)
    await open(x,id)
    await action(a,id,'terms',terms)
    await wait(x,id,1)
  }
  // Skipping the stock half of an agreement must be rejected even for the borrower.
  await b.page.evaluate(async id=>{
    const {getFirestore,doc,getDoc,setDoc}=await import('/vendor/firebase.js')
    const ref=doc(getFirestore(),'posts',id), d=(await getDoc(ref)).data()
    try { await setDoc(ref,{...d,actor:d.host,stage:'handoff',checks:[],action:'agree',revision:d.revision+1}) }
    catch(e){if(e.code==='permission-denied') return;throw e}
    throw Error('Unlocked agreement allowed')
  },first)
  const results=await Promise.allSettled([action(b,first,'agree'),action(c,second,'agree')])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1,results.map(r=>r.status).join(','))
  const [buyer,id,other,otherId]=results[0].status==='fulfilled'?[b,first,c,second]:[c,second,b,first]
  await wait(a,stock,4)
  assert.equal((await one(a,stock)).slots[0].id,id)
  await open(a,otherId)
  await wait(a,otherId,1)
  await assert.rejects(()=>action(a,otherId,'terms',terms))
  await action(a,otherId,'terms',{...terms,at:dates.end,end:dates.end+3600000})
  await wait(other,otherId,2)
  await action(other,otherId,'agree')
  await wait(a,stock,5)
  assert.equal((await one(a,stock)).slots.length,2)
  await action(other,otherId,'cancel',{reason:'일정 변경'})
  await wait(a,stock,6)
  await open(a,id)
  for(const [i,[client,name]] of [[buyer,'confirm'],[a,'confirm'],[buyer,'return'],[a,'confirm'],[buyer,'confirm']].entries()){
    await wait(client,id,i+2)
    await action(client,id,name)
  }
  await wait(a,stock,7)
  assert.equal((await one(a,stock)).slots.length,0)
  await wait(buyer,stock,7)
  const repeat = await borrow(buyer)
  assert.notEqual(repeat,id)
  await open(a,repeat)
  await open(buyer,repeat)
  await action(a,repeat,'terms',{...terms,price:2000,deposit:5000,account:'예시계좌'})
  await wait(buyer,repeat,1)
  await action(buyer,repeat,'agree')
  await wait(a,stock,8)
  await action(buyer,repeat,'sent',{amount:7000})
  await wait(a,repeat,3)
  await action(a,repeat,'received',{target:buyer.u})
  for(const [i,[client,name]] of [[buyer,'confirm'],[a,'confirm'],[buyer,'return'],[a,'confirm'],[buyer,'confirm'],
    [a,'deposit'],[buyer,'returned']].entries()){
    await wait(client,repeat,i+4)
    await action(client,repeat,name,{amount:5000})
  }
  await wait(a,stock,9)
  assert.equal((await one(a,stock)).slots.length,0)
  assert.equal((await one(buyer,repeat)).stage,'done')
  // These categories have a custom icon on requests, but a booking keeps Package.
  for (const category of ['전자기기','학습용품','생활용품']) {
    const item = (await a.request({...row,category,action:'listItem',key:crypto.randomUUID()})).created
    await open(b,item)
    const id = (await action(b,item,'book',dates)).created
    await open(a,id)
    await open(b,id)
    await action(a,id,'terms',terms)
    await wait(b,id,1)
    assert.equal((await one(b,id)).photo,'Package')
    await action(b,id,'agree')
    await wait(a,id,2)
    assert.equal((await one(a,id)).stage,'handoff')
    await action(a,id,'cancel',{reason:'검증 완료'})
  }
  console.log('Lending roles, duplicate guard, direct denial, atomic overlap, adjacency, cancellation, return and repeat OK')
}
