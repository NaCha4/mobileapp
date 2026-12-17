const minute = 60000
function check(ok, message = '지금은 이 작업을 할 수 없어요.', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
const str = (v, max = 80, required = true) => {
  check(
    typeof v === 'string' && (!required || v.trim()) && v.length <= max,
    '입력 내용을 확인해 주세요.',
  )
  return v.trim()
}
const num = (v, min = 0, max = 10000000) => {
  check(Number.isSafeInteger(v) && v >= min && v <= max, '금액이나 숫자의 범위를 확인해 주세요.')
  return v
}
const done = (p) => ['done', 'cancel'].includes(p.stage)
const day = 86400000
function itemFields(b) {
  const from = num(b.from, 1, Date.now() + 365 * day)
  const at = num(b.at, Math.max(from, Date.now()) + minute, Date.now() + 366 * day)
  const image = b.image || ''
  check(!image || (typeof image === 'string' && image.length <= 60000 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image)), '물품 사진을 확인해 주세요.')
  check(['건당','시간당','하루'].includes(b.period) && ['새것','양호','사용감 있음'].includes(b.condition))
  return { kind:'rent', lend:true, cap:2, title:str(b.title,45), items:str(b.items,250),
    place:str(b.place,45), body:str(b.body,700,false), category:str(b.category,14),
    image, photo:'Package', tags:str(b.tags || '',110,false), from, at, period:b.period,
    condition:b.condition, price:num(b.price), deposit:num(b.deposit) }
}
function available(stock, at, end, except) {
  check(stock?.lend && !stock.paused && !stock.deleted && stock.from <= at && end <= stock.at,
    '물건의 대여 가능 기간을 확인해 주세요.')
  check(!stock.slots.some(x => x.id !== except && x.at < end && at < x.end),
    '이미 예약된 시간이에요. 다른 시간을 선택해 주세요.', 409)
}
function changeSlot(stock, deal, reserve) {
  if (reserve) {
    available(stock, deal.at, deal.end)
    const i = stock.slots.findIndex(x => x.at >= deal.end)
    stock.slotIndex = i < 0 ? stock.slots.length : i
    stock.slots.splice(stock.slotIndex, 0, { id:deal.id, at:deal.at, end:deal.end })
  } else {
    stock.slotIndex = stock.slots.findIndex(x => x.id === deal.id)
    check(stock.slotIndex >= 0, '예약을 다시 확인해 주세요.', 409)
    stock.slots.splice(stock.slotIndex, 1)
  }
  stock.revision++
}
// The first entry is the default. A revision protects positional edits across devices.
function updateBankBook(me, b) {
  const book = me.bankBook || { revision: 0, entries: [] }
  check(b.bookRevision === book.revision, '계좌 목록이 변경됐어요. 다시 열어 주세요.', 409)
  const entries = [...book.entries]
  const { index } = b
  const adding = b.operation === 'save' && index === -1
  if (!adding) check(Number.isInteger(index) && index >= 0 && index < entries.length)
  if (b.operation === 'remove') entries.splice(index, 1)
  else if (b.operation === 'primary') entries.unshift(...entries.splice(index, 1))
  else {
    check(b.operation === 'save')
    check(!adding || entries.length < 10, '계좌는 최대 10개까지 등록할 수 있어요.')
    const bank = str(b.bank, 20), holder = str(b.holder, 20), memo = str(b.memo || '', 30, false)
    const number = str(b.number, 40).replace(/\s/g, '')
    const digits = number.replace(/-/g, '')
    check(/^\d+(-\d+)*$/.test(number) && digits.length >= 6 && number.length <= 30,
      '계좌번호는 숫자 6자리 이상, 하이픈 포함 30자 이내로 입력해 주세요.')
    check(bank.length + number.length + holder.length <= 62, '은행명과 예금주 이름을 조금 줄여 주세요.')
    check(!entries.some((x, i) => i !== index && x.bank === bank && x.number.replace(/-/g, '') === digits),
      '이미 등록한 계좌예요.')
    const entry = { bank, number, holder, memo }
    if (adding) entries.push(entry)
    else entries[index] = entry
    if (b.primary) entries.unshift(...entries.splice(adding ? entries.length - 1 : index, 1))
  }
  me.bankBook = { entries, revision: book.revision + 1 }
}
const audience = (p) => p.stage === 'open' ? [...p.members, ...p.offers] : p.members
// A party belongs to its current members. Each rental offer has a separate room.
export function roomKeys(p, u) {
  if (!u || p.deleted) return []
  if (p.kind === 'food') return p.members.includes(u) ? [''] : []
  return p.host === u ? p.offers : p.offers.filter((id) => id === u)
}
export const roomId = (pid, room) => pid + ':' + room
const clearedAt = (user, id) => user?.chatClears?.[id] || 0
const closed = (p, key) => done(p) || (p.kind === 'rent' && p.stage !== 'open' && p.members[1] !== key)

function inbox(state, u) {
  const chats = new Map()
  for (const p of state.posts) {
    for (const room of roomKeys(p, u)) {
      const id = roomId(p.id, room)
      chats.set(id, {
        id, pid: p.id, room, closed: closed(p, room), at: p.created,
        seen: state.users[u].chatReads?.[id] || 0, unread: 0,
        clearedAt: clearedAt(state.users[u], id),
      })
    }
  }
  for (const m of state.previews || state.messages) {
    const chat = chats.get(roomId(m.pid, m.room))
    if (!chat || m.at <= chat.clearedAt) continue
    if (!chat.last || m.at >= chat.at) {
      chat.last = m
      chat.at = m.at
    }
    if (!m.event && m.from !== u && m.at > chat.seen) chat.unread++
  }
  return [...chats.values()].sort((a, b) => b.at - a.at)
}
export function transactionModel(
  state,
  { admin, demo = false, id = () => crypto.randomUUID(), storeProof },
) {
  function notify(ids, p, text, except, room) {
    for (const to of new Set(ids))
      if (to && to !== except) state.alerts.unshift({ to, id: id(), pid: p?.id, text, at: Date.now(), room })
  }
  const blocked = (a, b) => state.users[a]?.blocked.includes(b) || state.users[b]?.blocked.includes(a)
  function view(u) {
    const me = state.users[u],
      users = {}
    const scores = new Map()
    for (const p of state.posts) {
      for (const review of p.reviews) {
        const score = scores.get(review.to) || { sum: 0, count: 0 }
        score.sum += review.stars
        score.count++
        scores.set(review.to, score)
      }
    }
    for (const [k, x] of Object.entries(state.users)) {
      const score = scores.get(k)
      users[k] = {
        name: x.name,
        ...(x.npc && { npc: true }),
        avatar: x.avatar || '',
        verified: x.verified,
        score: score ? (score.sum / score.count).toFixed(1) : null,
      }
    }
    if (!demo && !me?.verified)
      return {
        demo,
        u,
        me,
        users: u ? { [u]: users[u] } : {},
        posts: [],
        messages: [],
        alerts: [],
        reports: [],
      }
    return {
      demo,
      u,
      me,
      users,
      admin: admin(u),
      chats: inbox(state, u),
      now: Date.now(),
      posts: state.posts
        .filter((p) => (!p.deleted && !p.booking) || p.members.includes(u))
        .map((p) => {
          const inside = p.members.includes(u),
            host = p.host === u
          const { account, paid, offers, checks, terms, proof, key, ...pub } = p
          return {
            ...pub,
            account: inside ? account : null,
            paid: inside && (host || p.kind === 'rent') ? paid : inside ? { [u]: paid[u] } : {},
            offers: host ? offers : offers.filter((x) => x === u),
            checks: inside ? checks : [],
            terms: inside ? terms : null,
            proof: inside ? proof : null,
          }
        }),
      messages: state.messages.filter((m) =>
        m.at > clearedAt(me, roomId(m.pid, m.room)) &&
        state.posts.some((p) => p.id === m.pid && roomKeys(p, u).includes(m.room)),
      ),
      alerts: state.alerts.filter((a) => a.to === u).slice(0, 100),
      reports: state.reports.filter((r) => admin(u) || r.from === u),
    }
  }
  function fields(b) {
    const food = b.kind === 'food'
    check(food || b.kind === 'rent')
    const at = num(b.at, Date.now() + 1000, Date.now() + 366 * 86400000)
    const f = {
      kind: b.kind,
      title: str(b.title, 45),
      body: str(b.body, 700, false),
      category: str(b.category, 14),
      place: str(b.place, 45),
      at,
      items: str(b.items, 250),
      cap: food ? num(b.cap, 2, 8) : 2,
    }
    if (food) {
      const total = num(b.subtotal, 1) + num(b.delivery) - num(b.discount)
      check(total > 0 && total === b.total, '합계가 맞지 않아요. 금액을 확인해 주세요.')
      return {
        ...f,
        price: Math.floor(total / f.cap),
        subtotal: b.subtotal,
        discount: b.discount,
        delivery: b.delivery,
        account: str(b.account, 70),
        photo:
          {
            피자: 'pizza',
            치킨: 'chicken',
            버거: 'burger',
            일식: 'sushi',
            양식: 'pasta',
            샐러드: 'salad',
          }[b.category] || 'Utensils',
      }
    }
    return {
      ...f,
      price: num(b.price),
      deposit: num(b.deposit),
      end: num(b.end, at + minute, at + 90 * 86400000),
      photo:
        { 전자기기: 'Cable', 학습용품: 'Calculator', 생활용품: 'Umbrella' }[b.category] || 'Package',
    }
  }
  function change(u, b) {
    const { users, posts } = state,
      me = users[u],
      a = b.action
    check(me, '로그인이 필요해요.', 401)
    if (a === 'seen') {
      me.seen = Date.now()
      return
    }
    if (a === 'name') {
      const name = str(b.name, 12)
      if (b.avatar !== undefined) {
        check(me.verified && typeof b.avatar === 'string' && b.avatar.length <= 16384 &&
          (!b.avatar || /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(b.avatar)),
          '프로필 사진을 확인해 주세요.')
        me.avatar = b.avatar
      }
      me.name = name
      return
    }
    if (a === 'resolve') {
      const r = state.reports.find((x) => x.id === b.rid)
      check(admin(u) && r)
      r.result = str(b.result, 300)
      notify([r.from], null, '신고 검토 완료 · ' + r.result)
      return
    }
    check(me.verified, '한양대 이메일 인증이 필요해요.', 403)
    if (a === 'bankBook') return updateBankBook(me, b)
    if (a === 'block') {
      check(users[b.target] && u !== b.target)
      me.blocked = me.blocked.includes(b.target)
        ? me.blocked.filter((x) => x !== b.target)
        : [...me.blocked, b.target]
      return
    }
    if (a === 'create' || a === 'listItem') {
      check(!posts.some((p) => p.host === u && p.key === b.key), '이미 등록한 글이에요.')
      const p = {
        ...(a === 'listItem' ? { ...itemFields(b), slots:[], paused:false } : fields(b)),
        id: id(),
        key: str(b.key),
        host: u,
        members: [u],
        stage: 'open',
        offers: [],
        paid: {},
        checks: [],
        reviews: [],
        created: Date.now(),
        revision: 0,
      }
      posts.unshift(p)
      return p.id
    }
    const p = posts.find((p) => p.id === b.pid)
    check(p && !p.deleted, '삭제되었거나 찾을 수 없는 글이에요.', 404)
    const host = p.host === u,
      inside = p.members.includes(u),
      food = p.kind === 'food',
      owner = p.members[1],
      payer = food ? !host : host
    const is = (...stages) => stages.includes(p.stage)
    const open = is('open') && p.at > Date.now()
    const tell = (msg, ids = audience(p)) => notify(ids, p, p.title + ' · ' + msg, u)
    if (a === 'like') {
      me.likes = me.likes.includes(p.id) ? me.likes.filter((x) => x !== p.id) : [...me.likes, p.id]
      return
    }
    if (a === 'report') {
      const reason = str(b.reason, 400)
      state.reports.unshift({ id: id(), from: u, pid: p.id, reason, at: Date.now() })
      tell('신고가 접수됐어요.', Object.keys(users).filter(admin))
      return
    }
    if (a === 'chat' || a === 'readChat' || a === 'clearChat') {
      const room = food ? '' : host ? b.room : u
      check(roomKeys(p, u).includes(room) && (b.room ?? room) === room, '대화에 참여할 수 없어요.')
      if (a === 'clearChat') {
        // Only clear through the message visible when the confirmation opened.
        const id = roomId(p.id, room)
        const history = state.previews || state.messages
        check(b.room === room && (b.at === p.created || history.some(m =>
          m.pid === p.id && m.room === room && m.at === b.at)), '대화가 변경됐어요. 다시 확인해 주세요.', 409)
        me.chatClears ??= {}
        me.chatClears[id] = Math.max(clearedAt(me, id), b.at)
        return
      }
      if (a === 'readChat') {
        const m = state.messages.find((x) => x.pid === p.id && x.room === room && x.id === b.mid)
        check(m, '메시지를 찾을 수 없어요.')
        const id = roomId(p.id, room)
        me.chatReads ??= {}
        me.chatReads[id] = Math.max(me.chatReads[id] || 0, m.at)
        return
      }
      const ids = food ? p.members : [p.host, room]
      check(!ids.some((x) => blocked(u, x)), '차단한 사용자와는 대화할 수 없어요.')
      check(!closed(p, room), '종료된 채팅이에요.')
      const text = str(b.text, 600)
      state.messages.push({ id: id(), from: u, host: p.host, room, pid: p.id, text, at: Date.now() })
      notify(ids, p, p.title + ' · ' + me.name + '님의 새 메시지', u, room)
      return
    }
    check(b.revision === p.revision, '거래 상태가 바뀌었어요. 최신 내용을 확인해 주세요.', 409)
    if (p.lend) {
      if (a === 'book') {
        check(!host && !blocked(u, p.host))
        const at = num(b.at, Date.now() + 1000, Date.now() + 366 * day)
        const end = num(b.end, at + minute, at + 90 * day)
        available(p, at, end)
        const previous = posts.filter(x => x.booking && x.stockId === p.id && x.host === u)
        check(previous.every(done), '이미 열린 거래 채팅이 있어요.', 409)
        const round = previous.length
        const pid = p.id + '_' + u + '_' + round
        const unit = p.period === '시간당' ? 3600000 : p.period === '하루' ? day : Infinity
        const price = num(p.price * Math.max(1, Math.ceil((end-at)/unit)))
        const deal = { id:pid, stockId:p.id, booking:true, round, kind:'rent', host:u, members:[u,p.host],
          offers:[p.host], title:p.title, category:p.category, photo:'Package', body:'', cap:2, items:p.items,
          price, deposit:p.deposit, at, end, place:p.place, paid:{}, stage:'terms', revision:0,
          created:Date.now(), reviews:[], checks:[] }
        posts.unshift(deal)
        notify([p.host],deal,p.title + ' · ' + me.name + '님이 대여를 신청했어요.',u,p.host)
        return pid
      }
      check(host, '소유자만 물건을 관리할 수 있어요.',403)
      if (a === 'pauseItem') p.paused = !p.paused
      else {
        check(!p.slots.length, '확정된 예약이 끝나면 변경할 수 있어요.')
        if (a === 'editItem') Object.assign(p, itemFields(b))
        else if (a === 'delete') p.deleted = true
        else check(false)
      }
      p.revision++
      return
    }
    const wasReserved = p.stockId && is('pay','handoff','using','return')
    if (a === 'edit' || a === 'delete') {
      check(host && is('open') && p.members.length === 1, '참여자가 있으면 변경할 수 없어요.')
      if (a === 'delete') {
        check(!food)
        tell('대여 요청이 삭제됐어요.')
        p.deleted = true
      } else {
        check(b.kind === p.kind)
        Object.assign(p, fields(b))
        tell('모집 조건이 변경됐어요.')
      }
    } else if (a === 'join') {
      check(
        open && !inside && !blocked(u, p.host) && p.members.length < p.cap && !p.offers.includes(u),
        '마감됐거나 이미 참여한 모집이에요.',
      )
      if (food) {
        p.members.push(u)
        if (p.members.length === p.cap) p.stage = 'pay'
      } else p.offers.push(u)
      tell(me.name + (food ? '님이 참여했어요.' : '님이 대여를 제안했어요.'), p.members)
    } else if (a === 'choose') {
      check(!food && host && open && p.offers.includes(b.target) && !blocked(u, b.target))
      p.members.push(b.target)
      p.stage = 'terms'
      tell('거래 상대가 결정됐어요.', p.offers)
    } else {
      check(inside, '참여자만 이용할 수 있어요.', 403)
      const amount = food ? p.price : p.price + p.deposit
      const pair = (next) => {
        check(!p.checks.includes(u), '이미 확인했어요.')
        p.checks.push(u)
        if (p.checks.length === p.members.length) {
          p.stage = next
          p.checks = []
        }
      }
      switch (a) {
        case 'leave':
          check(food && !host && is('open', 'pay') && !Object.keys(p.paid).length)
          p.members = p.members.filter((x) => x !== u)
          p.stage = 'open'
          tell('참여자가 나갔어요.')
          break
        case 'terms': {
          check(!food && is('terms', 'agree', 'pay') && !Object.keys(p.paid).length)
          const f = fields({
            ...p,
            ...b,
            kind: 'rent',
            title: p.title,
            category: p.category,
            body: p.body,
          })
          if (!host && b.stockId && !p.stockId) {
            const stock = posts.find(x => x.id === b.stockId)
            check(stock?.lend && stock.host === u)
            p.stockId = stock.id
          }
          if (p.stockId) available(posts.find(x => x.id === p.stockId), f.at, f.end, p.id)
          if (!host && f.price + f.deposit) p.account = str(b.account, 70)
          // A proposal changes negotiation fields only. Keep the booking's original icon.
          const { items, place, at, end, price, deposit } = f
          Object.assign(p, { items, place, at, end, price, deposit })
          p.terms = u
          p.checks = [u]
          p.stage = 'agree'
          tell('새 조건을 확인해 주세요.')
          break
        }
        case 'agree':
          check(
            !food && is('agree') && (p.account || !amount) && p.at > Date.now(),
            '소유자의 입금 계좌와 일정을 확인해 주세요.',
          )
          check(
            p.stockId || !posts.some(
              (x) =>
                x !== p &&
                !x.npc &&
                x.kind === 'rent' &&
                !done(x) && !x.lend && !['terms','agree'].includes(x.stage) &&
                x.members[1] === owner &&
                x.items.trim() === p.items.trim() &&
                x.at < p.end &&
                p.at < x.end,
            ),
            '같은 물품의 대여 일정이 겹쳐요.',
          )
          pair('pay')
          if (!amount) p.stage = 'handoff'
          tell('조건 합의가 완료됐어요.')
          break
        case 'sent':
          check(
            is('pay') && payer && !p.paid[u] && amount === b.amount,
            '송금 금액이나 상태를 확인해 주세요.',
          )
          p.paid[u] = 'sent'
          tell('송금 내역을 확인해 주세요.', [food ? p.host : owner])
          break
        case 'received':
        case 'reject':
          check(is('pay') && !payer && p.members.includes(b.target) && p.paid[b.target] === 'sent')
          if (a === 'reject') {
            delete p.paid[b.target]
            tell('입금이 확인되지 않았어요. 채팅으로 확인해 주세요.', [b.target])
          } else {
            p.paid[b.target] = 'ok'
            if (food ? p.members.slice(1).every((x) => p.paid[x] === 'ok') : p.paid[p.host] === 'ok')
              p.stage = food ? 'order' : 'handoff'
            tell('입금이 확인됐어요.')
          }
          break
        case 'order': {
          check(food && host && is('order'))
          check(
            b.actual === p.subtotal + p.delivery - p.discount,
            '예상 금액과 달라요. 채팅으로 조율하고 필요하면 취소·환불해 주세요.',
          )
          check(
            typeof b.image === 'string' && b.image.startsWith('data:image/jpeg;base64,'),
            '주문 증빙을 첨부해 주세요.',
          )
          const data = Uint8Array.from(atob(b.image.split(',')[1]), (c) => c.charCodeAt(0))
          check(
            data.length < 1500000 && data[0] === 255 && data[1] === 216,
            '주문 이미지를 확인해 주세요.',
          )
          storeProof(p.id, data)
          p.proof = true
          p.stage = 'delivery'
          tell('주문이 인증됐어요.')
          break
        }
        case 'pickup':
          check(host && is('delivery'))
          p.notice = str(b.notice, 240)
          p.stage = 'pickup'
          tell(p.notice)
          break
        case 'confirm':
          check(is('pickup', 'handoff', 'return'))
          pair({ pickup: 'done', handoff: 'using', return: p.deposit ? 'deposit' : 'done' }[p.stage])
          tell(p.stage === 'done' ? '거래가 완료됐어요.' : '상대가 확인했어요.')
          break
        case 'return':
          check(host && is('using'))
          p.stage = 'return'
          tell('반납을 확인해 주세요.')
          break
        case 'deposit':
          check(!host && is('deposit') && b.amount === p.deposit)
          p.stage = 'returned'
          tell('보증금 수령을 확인해 주세요.')
          break
        case 'returned':
          check(host && is('returned'))
          p.stage = 'done'
          tell('거래가 완료됐어요.')
          break
        case 'cancel':
          check(
            (host || !food) &&
              is('open', 'pay', 'order', 'delivery', 'terms', 'agree', 'handoff') &&
              (!p.checks.length || is('agree')),
          )
          p.stage = Object.keys(p.paid).length ? 'refund' : 'cancel'
          p.reason = str(b.reason, 200)
          p.checks = []
          tell('취소 요청 · ' + p.reason)
          break
        case 'refund':
          check(
            is('refund') && !p.checks.includes(u) && b.amount === amount && (payer ? p.paid[u] : true),
          )
          p.checks.push(u)
          p.checks = [...new Set(p.checks)]
          if ([food ? p.host : owner, ...Object.keys(p.paid)].every((k) => p.checks.includes(k)))
            p.stage = 'cancel'
          tell('환불 확인 상태가 바뀌었어요.')
          break
        case 'review':
          check(
            is('done') &&
              p.members.includes(b.target) &&
              b.target !== u &&
              !p.reviews.some((r) => r.from === u && r.to === b.target),
          )
          p.reviews.push({ from: u, to: b.target, stars: num(b.stars, 1, 5), text: str(b.text, 160) })
          tell('새 후기가 도착했어요.', [b.target])
          break
        default:
          check(false)
      }
    }
    const reserved = p.stockId && is('pay','handoff','using','return')
    if (Boolean(wasReserved) !== Boolean(reserved)) {
      const stock = posts.find(x => x.id === p.stockId)
      check(stock?.lend && stock.host === owner)
      changeSlot(stock, p, reserved)
    }
    p.revision++
    // Event labels are rendered from the committed action, never from user text.
    if (['join', 'choose', 'order', 'pickup'].includes(a) || (a === 'received' && is('order'))) {
      const room = food ? '' : a === 'join' ? u : b.target
      state.messages.push({
        id: p.id + '-event-' + p.revision, from: u, host: p.host, pid: p.id, room, at: Date.now(),
        event: a, stage: p.stage, revision: p.revision,
        eta: a === 'order' ? str(b.eta ?? '', 40, false) : '',
      })
    }
  }

  return { view, change }
}
