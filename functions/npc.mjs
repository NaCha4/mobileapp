import { randomUUID } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { nextSlot, npcIds, persona, acceptance, closingLine, rentalLine, farewell } from './npc-catalog.mjs'
import { lenderIds, lenderSlot, lenderPersona, rentalTerms } from './npc-lending.mjs'

const boardIds = [...npcIds,...lenderIds]

const check = (ok, status = 400) => {
  if (!ok) throw Object.assign(new Error('Invalid NPC action'), { status })
}
const text = (s, max) => typeof s === 'string' && s.trim().length && s.length <= max
const amount = n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000
const finished = p => ['cancel', 'done'].includes(p.stage)
// Private subdocuments are never returned with the member-visible board.
const roomIndex = slotRef => slotRef.collection('private').doc('rooms')
function replaceSlot(tx, ref, now, previous) {
  if (lenderIds.includes(ref.id)) return tx.set(ref,lenderSlot(ref.id, now, previous))
  const next = nextSlot(ref.id, now, previous)
  tx.set(ref, next)
  tx.set(roomIndex(ref), { pid: next.post.id, owners: [] })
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
  book: ['revision','at','end'],
  sync: [], join: ['revision'], chat: ['revision', 'text'], readChat: ['mid'], accept: ['revision'],
  terms: ['revision','price','deposit','at','end','place','items'],
  confirm: ['revision'], return: ['revision'],
  cancel: ['revision'], leave: ['revision'], review: ['revision','stars','text'],
}
function validate(b) {
  check(typeof b.action === 'string' && Object.hasOwn(actions, b.action))
  const keys = ['task','action',...(b.action === 'sync' ? [] : ['pid']),...actions[b.action]]
  check(keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b,k)))
  if (b.action === 'sync') return
  check(typeof b.pid === 'string' && /^npc\d\d-[a-f0-9-]{36}$/.test(b.pid) && boardIds.includes(b.pid.slice(0,5)))
  if (b.action === 'readChat') check(text(b.mid, 40))
  else check(Number.isSafeInteger(b.revision))
  if (b.action === 'chat') check(text(b.text, 600))
  if (b.action === 'terms') {
    check(amount(b.price) && amount(b.deposit) && text(b.place,45) && text(b.items,250))
  }
  if (b.action === 'terms' || b.action === 'book') {
    check(Number.isSafeInteger(b.at) && Number.isSafeInteger(b.end) &&
      b.at > Date.now() && b.at < Date.now() + 366 * 86400000 &&
      b.end >= b.at + 60000 && b.end <= b.at + 90 * 86400000)
  }
  if (b.action === 'review') check(text(b.text,160) && Number.isInteger(b.stars) && b.stars >= 1 && b.stars <= 5)
}

function checkWindow(s, {at,end}) {
  check(at > Date.now() && at >= s.from && end <= s.at && end >= at+60000 &&
    !s.slots.some(x => x.at < end && at < x.end),409)
}
function newBooking(stock, uid, body, now) {
  checkWindow(stock,body)
  const { id:listingId, lend, slots, ...item } = stock
  const pid = stock.host+'-'+randomUUID()
  const suggestion = rentalTerms(stock,body)
  const post = { ...item, ...suggestion, id:pid, listingId, rate:stock.price, booking:true,
    members:[stock.host,uid], offers:[uid], created:now, revision:1, talked:true, suggestion }
  const deal = { pid, owner:uid, post, history:[], seen:0 }
  add(deal,uid,stock.title+' 대여 신청했어요.')
  add(deal,stock.host,'그 시간에 빌려드릴 수 있어요. '+stock.body)
  return deal
}
const lenderLines = {
  handoff:'예약했어요. 구성품을 확인하고 받아 주세요!',
  using:'잘 쓰시고 반납할 때 알려 주세요.',
  return:'물건 잘 받았어요. 반납 완료를 확인해 주세요.',
  done:'반납 끝났어요. 다음에도 필요하면 말씀해 주세요!',
  cancel:'신청 취소했어요. 다음에 또 빌려 가세요.',
}
function move(deal, b, reply, stock) {
  const { post: p, owner } = deal
  const meal = p.kind === 'food'
  const atStage = stage => check(p.stage === stage, 409)
  const step = stage => {
    p.stage = stage
    const line = p.npcLender ? lenderLines[stage] : stage === 'pickup' || stage === 'handoff' ? acceptance(p.host)
      : stage === 'using' || stage === 'return' ? rentalLine(p.host,stage) : farewell(p.host,stage)
    if (p.host === 'npc03') {
      const english = { done:'Thanks!!', cancel:'Ah okay, no worries!' }
      add(deal, p.host, english[stage] || line, { translation: stage === 'pickup' ? '좋아요, 반씩 나눠요!' : line })
    } else add(deal, p.host, line)
  }
  check(p.revision === b.revision, 409)
  switch (b.action) {
    case 'chat':
      check(!finished(p), 409)
      add(deal, owner, b.text.trim())
      add(deal, p.host, reply.text, reply.translation ? { translation: reply.translation } : {})
      if (p.stage === 'open' && !p.npcLender) {
        p.talked = true
        if (reply.ready) p.suggestion = { ...p.suggestion, ...reply.offer }
        else if (reply.declined) delete p.suggestion
      }
      break
    case 'terms': {
      atStage('open')
      check(!meal && p.talked)
      if (p.npcLender) {
        checkWindow(stock,b)
        const terms = rentalTerms(stock,b)
        check(b.price === terms.price && b.deposit === terms.deposit && b.items === terms.items)
        Object.assign(p,terms,{suggestion:terms})
        add(deal,owner,'대여 조건 변경 · '+terms.place+' · 대여료 '+terms.price+'원')
        add(deal,p.host,'네, 변경한 조건으로 빌려드릴게요.')
        break
      }
      const budget = Math.ceil(p.price * 1.25)
      p.suggestion = { price: Math.min(b.price, budget), deposit: b.deposit, place: b.place,
        items: b.items, at: b.at, end: b.end }
      add(deal,owner,'대여 조건 제안 · ' + b.place + ' · 대여료 ' + b.price + '원 · 보증금 ' + b.deposit + '원')
      add(deal, p.host, rentalLine(p.host,'terms',b.price > budget ? budget : null))
      break
    }
    case 'accept': {
      atStage('open')
      check(p.talked && p.suggestion && (p.suggestion.at ?? p.at) > Date.now(),409)
      Object.assign(p,p.suggestion)
      delete p.suggestion
      add(deal,owner,'거래 수락했어요!')
      // Prices are negotiation terms only. NPCs never initiate a payment.
      step(meal ? 'pickup' : 'handoff')
      break
    }
    case 'confirm':
      if (meal) { atStage('pickup'); step('done') }
      else if (p.stage === 'handoff') step('using')
      else { atStage('return'); step('done') }
      break
    case 'return':
      atStage('using')
      step('return')
      break
    case 'leave':
    case 'cancel':
      check(['handoff','pickup'].includes(p.stage) || (p.npcLender && p.stage==='open' && b.action==='cancel'),409)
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
      const rows = await tx.getAll(...boardIds.map(id => slots.doc(id)))
      const now = Date.now()
      for (const row of rows) {
        const slot = row.data()
        if (!slot || slot.post.at <= now) replaceSlot(tx, row.ref, now, slot)
      }
    })
    return { ok: true }
  }
  const { pid, action } = body
  // A new chat is just a local composer until the member sends a message.
  // Reuse the normal join transaction (including its block and quota checks).
  if (action === 'chat' && body.revision === 0) {
    const { deal } = await npcAction(db, uid, { task:'npc', action:'join', pid, revision:0 })
    check(deal.post.revision === 1 && !deal.history.length,409)
    body = { ...body, revision:deal.post.revision }
  }
  const host = pid.slice(0,5)
  const trades = db.collection('npcTrades')
  const ref = trades.doc(pid + '_' + uid)
  const slotRef = slots.doc(host)
  const index = roomIndex(slotRef)
  function available(slot, listingId = pid) {
    check(slot?.post.id === listingId && slot.post.at > Date.now(),409)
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
    if (deal.post.stage === 'open') available(slotDoc.data(),deal.post.listingId)
    check(!finished(deal.post) && body.revision === deal.post.revision,409)
    check(!prefs.data()?.blocked?.includes(host),403)
    reply = await respond(deal.post, deal.post.npcLender ? lenderPersona(host) : persona(host), deal.history.slice(-9), body.text.trim())
  }
  return db.runTransaction(async tx => {
    if (action === 'join' || action === 'book') {
      const booking = action === 'book'
      check(booking === lenderIds.includes(host))
      const limit = db.collection('npcLimits').doc(uid)
      const pointer = slotRef.collection('private').doc('borrow-'+uid)
      const [slotDoc, quota, prefs, existing, rooms] = await tx.getAll(slotRef, limit, db.collection('people').doc(uid),
        ...(booking ? [pointer] : [ref,index]))
      const slot = slotDoc.data(), now = Date.now()
      available(slot)
      check(!prefs.data()?.blocked?.includes(host),403)
      if (booking) {
        if (existing.get('listingId') === pid) {
          const prev = (await tx.get(trades.doc(existing.get('pid')+'_'+uid))).data()
          check(prev?.owner === uid && prev.post.listingId === pid,403)
          if (!finished(prev.post) && (prev.post.stage !== 'open' || prev.post.at > now)) return {deal:prev}
        }
      } else {
        const owners = rooms.get('pid') === pid ? rooms.get('owners') : []
        if (!owners.includes(uid)) tx.set(index, { pid, owners: [...owners, uid] })
        if (existing.exists) return { deal: requireOwner(existing.data()) }
        check((slot.inquiries || 0) < 100,429)
      }
      check(body.revision === 0)
      const recent = (quota.data()?.recent || []).filter(t => t > now - 60000)
      check(recent.length < 10,429)
      tx.set(limit,{ recent: [...recent, now] })
      if (booking) {
        const deal = newBooking(slot.post,uid,body,now)
        tx.create(trades.doc(deal.pid+'_'+uid),deal)
        tx.set(pointer,{listingId:pid,pid:deal.pid})
        return { deal }
      }
      const post = structuredClone(slot.post)
      post.members.push(uid)
      post.revision++
      if (post.kind === 'rent') post.offers.push(uid)
      const deal = { pid, owner: uid, post, history: [], seen: 0 }
      tx.create(ref,deal)
      tx.update(slotRef,{ inquiries: (slot.inquiries || 0) + 1 })
      return { deal }
    }
    const deal = requireOwner((await tx.get(ref)).data())
    if (action === 'readChat') {
      const message = deal.history.find(m => m.id === body.mid)
      if (message && message.at > deal.seen) tx.update(ref,{ seen: message.at })
      return { ok:true }
    }
    if (deal.post.npcLender) {
      const p = deal.post
      const slot = (await tx.get(slotRef)).data()
      const stock = slot?.post
      if (p.stage === 'open' && action !== 'cancel') {
        available(slot,p.listingId)
        check(p.at > Date.now(),409)
        check(!(await tx.get(db.collection('people').doc(uid))).get('blocked')?.includes(host),403)
      }
      move(deal,body,reply,stock)
      if (action === 'accept') {
        checkWindow(stock,p)
        const slots = stock.slots.filter(x=>x.end > Date.now())
        check(slots.length < 128,429)
        // The board never contains a private room ID or a member identifier.
        deal.reservation = randomUUID()
        slots.push({id:deal.reservation,at:p.at,end:p.end})
        tx.update(slotRef,{'post.slots':slots.sort((a,b)=>a.at-b.at)})
      } else if (finished(p) && deal.reservation && stock?.id === p.listingId) {
        tx.update(slotRef,{'post.slots':stock.slots.filter(x=>x.id!==deal.reservation)})
        delete deal.reservation
      }
      tx.set(ref,deal)
      return {deal}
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
        const others = refs.length ? await tx.getAll(...refs, {fieldMask:['owner','lastAt','post.talked']}) : []
        for (const doc of others) {
          check(doc.exists && doc.id === pid + '_' + doc.get('owner'), 409)
          const closed = { 'post.stage':'cancel', 'post.lost':true, 'post.revision':FieldValue.increment(1),
            'post.suggestion':FieldValue.delete() }
          if (!doc.get('post.talked')) {
            tx.update(doc.ref,closed)
            continue
          }
          const room = slot.post.kind === 'rent' ? doc.get('owner') : ''
          const lastAt = Math.max(Date.now(), (doc.get('lastAt') || 0) + 1)
          const closing = message(pid,host,host,room,closingLine(host),lastAt,
            host === 'npc03' ? { translation:'앗 죄송해요, 방금 같이 주문할 분 구했어요!' } : {})
          tx.update(doc.ref,{ ...closed, history:FieldValue.arrayUnion(closing), lastAt })
        }
        replaceSlot(tx,slotRef,Date.now(),slot)
      }
    }
    move(deal,body,reply)
    tx.set(ref,deal)
    return { deal }
  })
}
