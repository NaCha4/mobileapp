import { randomUUID } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { nextSlot, npcIds, persona, closingLine } from './npc-catalog.mjs'

const check = (ok, status = 400) => {
  if (!ok) throw Object.assign(new Error('Invalid NPC action'), { status })
}
const text = (s, max) => typeof s === 'string' && s.trim().length && s.length <= max
const amount = n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000
const finished = p => ['cancel', 'done'].includes(p.stage)
// Private subdocuments are never returned with the member-visible board.
const roomIndex = slotRef => slotRef.collection('private').doc('rooms')
function replaceSlot(tx, ref, now, previous) {
  const next = nextSlot(ref.id, now, previous)
  tx.set(ref, next)
  tx.set(roomIndex(ref), { pid: next.post.id, owners: [] })
}
const messages = {
  pay: '두 명이 모였어요. 거래 진행에서 모의 정산을 확인해 주세요.',
  pickup: '모의 주문이 끝났어요. 수령 확인을 누르면 반띵이 완료돼요.',
  handoff: '모의 정산이 끝났어요. 물품 전달을 확인해 주세요.',
  using: '잘 쓸게요! 반납을 진행하려면 거래 진행에서 반납 요청을 눌러 주세요.',
  return: '물건을 돌려드렸어요. 반납 상태를 확인해 주세요.',
  deposit: '반납 확인 감사합니다. 모의 보증금 반환을 부탁드려요.',
  done: '거래가 완료됐어요. 감사합니다!',
  cancel: '거래가 취소됐어요. 실제로 오간 금액은 없어요.',
}
function message(pid, from, host, room, line, at, extra = {}) {
  return { id: randomUUID(), from, pid, host, room, text: line, at, ...extra }
}
function add(deal, from, line, extra = {}) {
  const { post: p, owner, history } = deal
  const at = Math.max(Date.now(), (history.at(-1)?.at || 0) + 1)
  history.push(message(p.id,from,p.host,p.kind === 'rent' ? owner : '',line,at,extra))
  deal.lastAt = at
  if (history.length > 100) history.shift()
}
const actions = {
  sync: [], join: ['revision'], chat: ['revision', 'text'], readChat: ['mid'], accept: ['revision'],
  terms: ['revision','price','deposit','at','end','place','items'], sent: ['revision'],
  received: ['revision'], confirm: ['revision'], return: ['revision'], deposit: ['revision'],
  cancel: ['revision'], leave: ['revision'], review: ['revision','stars','text'],
}
function validate(b) {
  check(typeof b.action === 'string' && Object.hasOwn(actions, b.action))
  const keys = ['task','action',...(b.action === 'sync' ? [] : ['pid']),...actions[b.action]]
  check(keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b,k)))
  if (b.action === 'sync') return
  check(typeof b.pid === 'string' && /^npc\d\d-[a-f0-9-]{36}$/.test(b.pid) && npcIds.includes(b.pid.slice(0,5)))
  if (b.action === 'readChat') check(text(b.mid, 40))
  else check(Number.isSafeInteger(b.revision))
  if (b.action === 'chat') check(text(b.text, 600))
  if (b.action === 'terms') {
    check(amount(b.price) && amount(b.deposit) && text(b.place,45) && text(b.items,250))
    check(Number.isSafeInteger(b.at) && Number.isSafeInteger(b.end) &&
      b.at > Date.now() && b.at < Date.now() + 366 * 86400000 &&
      b.end >= b.at + 60000 && b.end <= b.at + 90 * 86400000)
  }
  if (b.action === 'review') check(text(b.text,160) && Number.isInteger(b.stars) && b.stars >= 1 && b.stars <= 5)
}

function move(deal, b, reply) {
  const { post: p, owner } = deal
  const meal = p.kind === 'food'
  const atStage = stage => check(p.stage === stage, 409)
  const step = stage => {
    p.stage = stage
    add(deal, p.host, messages[stage])
  }
  check(p.revision === b.revision, 409)
  switch (b.action) {
    case 'chat':
      check(!finished(p), 409)
      add(deal, owner, b.text.trim())
      add(deal, p.host, reply.text, reply.translation ? { translation: reply.translation } : {})
      if (p.stage === 'open') {
        p.talked = true
        if (reply.ready) p.suggestion = { ...p.suggestion, ...reply.offer }
        else if (reply.declined) delete p.suggestion
      }
      break
    case 'terms': {
      atStage('open')
      check(!meal && p.talked)
      const budget = Math.ceil(p.price * 1.25)
      p.suggestion = { price: Math.min(b.price, budget), deposit: b.deposit, place: b.place,
        items: b.items, at: b.at, end: b.end }
      add(deal,owner,'대여 조건 제안 · ' + b.place + ' · 대여료 ' + b.price + '원 · 보증금 ' + b.deposit + '원')
      if (b.price > budget) {
        add(deal, p.host, '예산이 조금 넘어요. 대여료 ' + budget.toLocaleString('ko-KR') + '원은 어떠세요?')
      } else add(deal,p.host,'말씀하신 조건 좋아요! 위에서 확인하고 수락해 주세요.')
      break
    }
    case 'accept': {
      atStage('open')
      check(p.talked && p.suggestion && (p.suggestion.at ?? p.at) > Date.now(),409)
      Object.assign(p,p.suggestion)
      delete p.suggestion
      add(deal,owner,'거래 조건을 확인하고 수락했어요.')
      if (meal) step('pay')
      else if (p.price + p.deposit) {
        p.stage = 'pay'
        p.paid[p.host] = 'sent'
        add(deal, p.host, '제안에 동의했어요. 대여료와 보증금 합계 ' +
          (p.price + p.deposit).toLocaleString('ko-KR') + '원을 모의 송금했어요. 거래 진행에서 확인해 주세요.')
      } else step('handoff')
      break
    }
    case 'sent':
      atStage('pay')
      check(meal)
      p.paid[owner] = 'ok'
      p.notice = p.place + ' · AI 모의 수령'
      step('pickup')
      break
    case 'received':
      atStage('pay')
      check(!meal && p.paid[p.host] === 'sent')
      p.paid[p.host] = 'ok'
      step('handoff')
      break
    case 'confirm':
      if (meal) { atStage('pickup'); step('done') }
      else if (p.stage === 'handoff') step('using')
      else { atStage('return'); step(p.deposit ? 'deposit' : 'done') }
      break
    case 'return':
      atStage('using')
      step('return')
      break
    case 'deposit':
      atStage('deposit')
      step('done')
      break
    case 'leave':
    case 'cancel':
      check(['pay','handoff','pickup'].includes(p.stage),409)
      step('cancel')
      break
    case 'review':
      atStage('done')
      check(!p.reviews.length,409)
      p.reviews.push({ from: owner, to: p.host, stars: b.stars, text: b.text.trim() })
      break
    default: check(false)
  }
  p.revision++
}

// No scheduler or inference loop. Refill expired invitations on demand and
// replace an accepted invitation in the same transaction as its private deal.
export async function npcAction(db, uid, body, respond) {
  validate(body)
  const slots = db.collection('npcBoard')
  if (body.action === 'sync') {
    await db.runTransaction(async tx => {
      const rows = await tx.getAll(...npcIds.map(id => slots.doc(id)))
      const now = Date.now()
      for (const row of rows) {
        const slot = row.data()
        if (!slot || slot.post.at <= now) replaceSlot(tx, row.ref, now, slot)
      }
    })
    return { ok: true }
  }
  const { pid, action } = body
  const host = pid.slice(0,5)
  const trades = db.collection('npcTrades')
  const ref = trades.doc(pid + '_' + uid)
  const slotRef = slots.doc(host)
  const index = roomIndex(slotRef)
  function available(slot) {
    check(slot?.post.id === pid && slot.post.at > Date.now(),409)
  }
  const requireOwner = deal => {
    check(deal?.owner === uid && deal.post.id === pid,403)
    return deal
  }
  let reply
  if (action === 'chat') {
    // Never put a paid request inside a retryable Firestore transaction.
    const [doc, slotDoc, prefs] = await db.getAll(ref,slotRef,db.collection('people').doc(uid))
    const deal = requireOwner(doc.data())
    if (deal.post.stage === 'open') available(slotDoc.data())
    check(!finished(deal.post) && body.revision === deal.post.revision,409)
    check(!prefs.data()?.blocked?.includes(host),403)
    reply = await respond(deal.post, persona(host), deal.history.slice(-9), body.text.trim())
  }
  return db.runTransaction(async tx => {
    if (action === 'join') {
      const limit = db.collection('npcLimits').doc(uid)
      const [slotDoc, quota, prefs, existing, rooms] = await tx.getAll(slotRef, limit, db.collection('people').doc(uid), ref, index)
      const slot = slotDoc.data(), now = Date.now()
      available(slot)
      const owners = rooms.get('pid') === pid ? rooms.get('owners') : []
      if (!owners.includes(uid)) tx.set(index, { pid, owners: [...owners, uid] })
      if (existing.exists) return { deal: requireOwner(existing.data()) }
      check(body.revision === 0)
      check((slot.inquiries || 0) < 100,429)
      check(!prefs.data()?.blocked?.includes(host),403)
      const recent = (quota.data()?.recent || []).filter(t => t > now - 60000)
      check(recent.length < 10,429)
      const post = structuredClone(slot.post)
      post.members.push(uid)
      post.revision++
      if (post.kind === 'rent') post.offers.push(uid)
      const deal = { pid, owner: uid, post, history: [], seen: 0 }
      if (host === 'npc03') add(deal,host,'Hi! Want to split this order with me?',{translation:'안녕하세요! 같이 주문하실래요?'})
      else add(deal,host,post.kind === 'food' ? '안녕하세요! 같이 주문하실래요? 궁금한 점도 편하게 물어보세요.'
        : '안녕하세요! 빌려주실 수 있나요? 시간이나 대여료는 조율할 수 있어요.')
      tx.create(ref,deal)
      tx.set(limit,{ recent: [...recent, now] })
      tx.update(slotRef,{ inquiries: (slot.inquiries || 0) + 1 })
      return { deal }
    }
    const deal = requireOwner((await tx.get(ref)).data())
    if (action === 'readChat') {
      const message = deal.history.find(m => m.id === body.mid)
      if (message && message.at > deal.seen) tx.update(ref,{ seen: message.at })
      return { ok:true }
    }
    if (deal.post.stage === 'open') {
      const slot = (await tx.get(slotRef)).data()
      available(slot)
      if (action === 'accept') {
        check(deal.post.talked && deal.post.suggestion && body.revision === deal.post.revision,409)
        // The production identity can batch-get known documents but cannot
        // list a collection. A sole pre-index caller already owns the only room.
        const rooms = await tx.get(index)
        const owners = new Set(rooms.get('pid') === pid ? rooms.get('owners') : [])
        owners.add(uid)
        check(owners.size === slot.inquiries, 409)
        owners.delete(uid)
        const refs = [...owners].map(owner => trades.doc(pid + '_' + owner))
        const others = refs.length ? await tx.getAll(...refs, {fieldMask:['owner','lastAt']}) : []
        for (const doc of others) {
          check(doc.exists && doc.id === pid + '_' + doc.get('owner'), 409)
          const room = slot.post.kind === 'rent' ? doc.get('owner') : ''
          const lastAt = Math.max(Date.now(), (doc.get('lastAt') || 0) + 1)
          const closing = message(pid,host,host,room,closingLine(host),lastAt,
            host === 'npc03' ? { translation:'죄송해요. 다른 분과 주문하기로 했어요. 다음에 같이 먹어요!' } : {})
          tx.update(doc.ref,{ 'post.stage':'cancel', 'post.lost':true, 'post.revision':FieldValue.increment(1),
            'post.suggestion':FieldValue.delete(), history:FieldValue.arrayUnion(closing), lastAt })
        }
        replaceSlot(tx,slotRef,Date.now(),slot)
      }
    }
    move(deal,body,reply)
    tx.set(ref,deal)
    return { deal }
  })
}
