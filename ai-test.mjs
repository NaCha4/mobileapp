import test from 'node:test'
import assert from 'node:assert/strict'
import { aiHandler, requestFor, extract } from './functions/ai.mjs'

const result = fields => ({ status: 'completed', output: [{ type: 'message',
  content: [{ type: 'output_text', text: JSON.stringify(fields) }] }] })
const image = 'data:image/jpeg;base64,/9j/AA=='
const translation = {task:'translate',text:'hello',language:'한국어'}
test('five strict response schemas, no arbitrary prompts, models or URLs', () => {
  for (const body of [{task:'photo',image}, {task:'receipt',image},
    {task:'terms',text:'대여료 3천 원'}, {task:'draft',text:'계산기',kind:'rent'},
    translation]) {
    const data = requestFor({ ...body, model: 'other', account: 'unused' })
    assert.equal(data.text.format.name, body.task)
    assert.equal(data.model, 'gpt-6-luna')
    assert.equal(data.store, false)
    assert.equal(data.text.format.schema.additionalProperties, false)
    assert.ok(!JSON.stringify(data).includes('unused'))
  }
  for (const body of [null, {task:'unknown'}, {task:'constructor'}, {task:'photo',image:'https://example.org'},
    {task:'translate',text:'x',language:'other'}, {...translation, text:'a'.repeat(701)}])
    assert.throws(() => requestFor(body))
})
test('only valid fields are returned, no payment details or invalid amounts', () => {
  const payload = requestFor({task:'terms',text:'010-0000-0000 test@example.org'})
  assert.ok(!JSON.stringify(payload).includes('010-0000'))
  assert.ok(!JSON.stringify(payload).includes('@example'))
  assert.deepEqual(extract('terms',result({price:-20,deposit:3000,at:'not a date',account:'unused',title:'x'})), {deposit:3000})
  assert.deepEqual(extract('receipt',result({total:24000,delivery:0,discount:'0',items:'치킨',price:300})),
    {total:24000,delivery:0,items:'치킨'})
  assert.throws(() => extract('draft',{status:'incomplete'}))
})
function setup(verify, ok = true) {
  let calls = 0
  const handle = aiHandler({verify, getKey: () => '', now: () => 123, send: async () => {
    calls++
    return { ok, json: async () => result({translation:'안녕하세요'}) }
  }})
  return async (changes = {}) => {
    let status = 200
    const response = { set(){}, sendStatus(n){ status=n }, status(n){status=n;return this},end(){},json(){} }
    await handle({method:'POST',is:()=>true,body:translation,
      get:k=>k==='origin'?'https://nacha4.github.io':'Bearer test', ...changes},response)
    return [status,calls]
  }
}
test('origin, verified account, limits and provider failures', async () => {
  const api = setup(async () => 'approved')
  assert.deepEqual(await api({get:()=>''}),[403,0])
  assert.deepEqual(await api({method:'OPTIONS'}),[204,0])
  assert.deepEqual(await api({method:'HEAD'}),[204,0])
  assert.deepEqual(await api({get:k=>k==='origin'?'https://nacha4.github.io':''}),[401,0])
  assert.deepEqual(await setup(async () => null)(),[403,0])
  assert.deepEqual(await setup(async () => {throw Error()})(),[401,0])
  assert.deepEqual(await api({body:{task:'arbitrary'}}),[400,0])
  assert.deepEqual(await api({body:{task:'search', text:'점심 만원 이하'}}),[400,0])
  assert.deepEqual(await setup(async () => 'approved',false)(),[502,1])
  for (let i=1;i<=15;i++) assert.deepEqual(await api(),[200,i])
  assert.deepEqual(await api(),[429,15])
})
