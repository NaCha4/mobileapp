import {test} from 'node:test'
import assert from 'node:assert/strict'
import {transactionModel} from './public/domain.js'
import * as Bill from './public/split.js'
import {mergeNpc} from './public/npc-web.js'

function party(mode='ask', amounts=null,cap=3) {
  const state={users:{},posts:[],messages:[],alerts:[],reports:[]}
  const ids=['a','b','c','d']
  for(const id of ids) state.users[id]={name:id,verified:true,blocked:[],likes:[]}
  const model=transactionModel(state,{admin:()=>false})
  const pid=model.change('a',{action:'create',key:'food',kind:'food',cap,place:'학교',title:'버거',category:'버거',items:'세트',
    at:Date.now()+3600000,subtotal:15000,delivery:3000,discount:2000,total:16000,account:'test',
    body:Bill.encode('메뉴 설명',mode,amounts)})
  const p=state.posts[0]
  const view=(id='a')=>model.view(id).posts[0]
  const act=(id,action,data={})=>{
    const {seq,epoch}=view().split
    model.change(id,{action,seq,epoch,revision:p.revision,pid,...data})
  }
  for(const id of ids.slice(1,cap))act(id,'join')
  return {state,view,act,p}
}
test('three seats, counter, stale approval, rejection, unanimous vote and payment lock',()=>{
  const {view,act}=party()
  const offer={amounts:[6000,7000,3000]}
  assert.throws(()=>act('b','sent',{amount:5333}))
  assert.throws(()=>act('d','proposeSplit',offer))
  for(const amounts of [[1,-1,16000],[.5,15999.5,0],[8000,8000],[7000,5000,3999]])
    assert.throws(()=>act('b','proposeSplit',{amounts}))
  act('b','proposeSplit',offer)
  act('a','approveSplit')
  assert.throws(()=>act('a','approveSplit'))
  act('c','proposeSplit',{amounts:[4000,5000,7000]})
  assert.throws(()=>act('a','approveSplit',{seq:1}))
  act('a','declineSplit')
  assert.equal(view().split.amounts,null)
  act('b','proposeSplit',offer)
  act('a','approveSplit')
  assert.equal(Bill.due(view(),'b'),null)
  act('c','approveSplit')
  assert.equal(Bill.due(view(),'c'),3000)
  assert.throws(()=>act('b','sent',{amount:5333}))
  act('b','sent',{amount:7000})
  assert.throws(()=>act('c','proposeSplit',offer))
  act('a','reject',{target:'b'})
  assert.throws(()=>act('c','proposeSplit',offer))
  act('b','sent',{amount:7000})
  act('c','sent',{amount:3000})
  act('a','cancel',{reason:'취소'})
  assert.equal(Bill.due(view(),'a'),10000)
  act('a','refund',{amount:10000})
  act('b','refund',{amount:7000})
  act('c','refund',{amount:3000})
  assert.equal(view().stage,'cancel')
})
test('a change of membership invalidates a prior split',()=>{
  const {act,view}=party('fixed',[9000,7000],2)
  assert.equal(Bill.due(view(),'b'),7000)
  act('b','proposeSplit',{amounts:[8000,8000]})
  act('a','approveSplit')
  act('b','leave')
  act('c','join')
  assert.equal(view().split.amounts,null)
  assert.throws(()=>act('c','sent',{amount:7000}))
})
test('even rounding, proportional discounts, zero shares and message impersonation',()=>{
  assert.deepEqual(Bill.even(10000,3),[3334,3333,3333])
  assert.deepEqual(Bill.distribute(2001,[9000,6000]),[1201,800])
  const {act,view}=party('fixed',[16000,0],2)
  act('a','chat',{text:'정산 제안 · 8000 / 8000'})
  assert.equal(Bill.due(view(),'b'),0)
  act('b','sent',{amount:0})
  act('a','received',{target:'b'})
  assert.equal(view().stage,'order')
})
test('private NPC quotes preserve the total and do not touch shared listings',()=>{
  const post={kind:'food',id:'f',host:'npc01',npc:true,price:12000,cap:3,stage:'open',at:Date.now()+10000}
  const history=[{from:'b',text:Bill.npcRequest(10000,'덜 먹을게요')},{from:'npc01',text:'네'}]
  const state={users:{b:{likes:[],chatReads:{}}},viewRoute:'chat/f',posts:[],previews:[],messages:[]}
  mergeNpc(state,'b',[],[{pid:'f',post,owner:'b',history}])
  assert.deepEqual(state.posts[0].mockBill,{mine:10000,host:14000,counter:false})
  assert.equal(post.mockBill,undefined)
  assert.equal(state.messages[1].originalText,'네')
  assert.equal(Bill.npcQuote(post,'제가 만원만 내도 될까요?').mine,10000)
  assert.equal(Bill.npcQuote(post,'가격이 1만원인가요?'),null)
  assert.equal(Bill.npcQuote(post,Bill.npcRequest(10,'')).counter,true)
})
test('only explicit offers create a mock quote',()=>{
  assert.equal(Bill.offeredWon('제가 치킨 조금 덜 먹을 테니까 만 원만 내도 될까요?'),10000)
  assert.equal(Bill.offeredWon('저는 8,500원 낼게요'),8500)
  assert.equal(Bill.offeredWon('제가 8천원 내면 될까요?'),8000)
  assert.equal(Bill.offeredWon('가격이 1만원인가요?'),null)
})
