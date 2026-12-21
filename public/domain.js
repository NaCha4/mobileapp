import * as Bill from './split.js?v=split1'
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
export const paymentOwner = (p) => p.kind === 'food' ? p.host : p.members[1]
const day = 86400000
function listingImage(value) {
  const image = value ?? ''
  check(typeof image === 'string' && image.length <= 60000 &&
    (!image || /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image)), '사진을 확인해 주세요.')
  return image
}
function itemFields(b) {
  const from = num(b.from, 1, Date.now() + 365 * day)
  const at = num(b.at, Math.max(from, Date.now()) + minute, Date.now() + 366 * day)
  const image = listingImage(b.image)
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
  if (!u || (p.deleted && !p.archived)) return []
  if (p.kind === 'food') return p.members.includes(u) ? [''] : []
  return p.host === u ? p.offers : p.offers.filter((id) => id === u)
}
export const roomId = (pid, room) => pid + ':' + room
const clearedAt = (user, id) => user?.chatClears?.[id] || 0
const exitedBy = (p, room) => p.closedRooms?.[room || 'party']
const closed = (p, key) => done(p) || !!exitedBy(p,key) ||
  (p.kind === 'rent' && p.stage !== 'open' && p.members[1] !== key)

function inbox(state, u) {
  const chats = new Map()
  for (const p of state.posts) {
    for (const room of roomKeys(p, u)) {
      const id = roomId(p.id, room)
      chats.set(id, {
        id, pid: p.id, room, closed: closed(p, room), at: p.created, revision: p.revision,
        exitedBy: exitedBy(p,room), inquiry: !p.npc && p.kind === 'rent' && p.stage === 'open',
        group: !p.npc && p.kind === 'food' && p.members.length > 2, npc: !!p.npc,
        seen: state.users[u].chatReads?.[id] || 0, unread: 0,
        clearedAt: clearedAt(state.users[u], id),
      })
    }
  }
  for (const m of state.previews || state.messages) {
    const chat = chats.get(roomId(m.pid, m.room))
    if (!chat || m.at <= chat.clearedAt || (chat.closed && chat.clearedAt && (chat.npc || chat.exitedBy === u))) continue
    if (!chat.last || m.at >= chat.at) {
      chat.last = m
      chat.at = m.at
    }
    if (!m.event && m.from !== u && m.at > chat.seen) chat.unread++
  }
  return [...chats.values()].sort((a, b) => b.at - a.at)
}
// Stable sample feedback belongs to the AI profile, independent of rotating posts.
const npcFeedback = {
  npc01: [[5, '공강두시간', '피자 조각 수까지 맞춰서 나눠 주셨어요.'], [5, '치즈냥', '콜라 담을 컵도 챙겨 오셨어요!'], [5, '소금빵러버', '주문 내역을 바로 공유해 주셨어요.']],
  npc02: [[5, '긱사생24', '기숙사 앞에서 시간 딱 맞춰 만났어요.'], [4, '겨울이', '답장은 짧았지만 위치가 정확했어요.']],
  npc03: [[5, '도토리빈', '영어랑 한국어로 메뉴를 적어 줘서 편했어요.'], [5, '민트초코', '주문 옵션을 한 번 더 확인해 줬어요.'], [5, '유자에이드', '음료가 바뀌었는데 바로 찾아 주셨어요.']],
  npc04: [[5, '학정지박령', '시험 전에 여유 있게 받아서 좋았어요.'], [5, '달콩', '도착 예정 시간을 중간에 알려 주셨어요.']],
  npc05: [[5, '참치마요', '못 먹는 재료부터 물어봐 주셔서 감사했어요.'], [5, '쑥라떼', '소스를 따로 요청해 주셨어요.'], [4, '오월의밤', '메뉴 정하는 데 조금 걸렸지만 맛있었어요.']],
  npc06: [[5, '배고픈감자', '할인 쿠폰까지 적용해서 나눠 냈어요.'], [4, '두부네', '정산은 정확했는데 답이 조금 늦었어요.']],
  npc07: [[5, '동방요정', '동아리 모임 전에 빠르게 받아 갔어요.'], [4, '귤한박스', '만나는 곳이 한 번 바뀌었지만 잘 찾았어요.'], [5, '스물셋', '배달 오자마자 연락 주셨어요.']],
  npc08: [[5, '저녁러닝', '운동 끝나는 시간에 맞춰 주문해 줬어요.'], [5, '모카칩', '양이 충분한 세트를 추천해 줬어요.']],
  npc09: [[5, '하루한끼', '수업이 늦게 끝났는데 기다려 주셨어요.'], [5, '찹쌀도넛', '공강 시간에 맞춰 주셔서 편했어요.'], [5, '창가자리', '건물 입구를 사진으로 알려 주셨어요.']],
  npc10: [[5, '낮잠필수', '메뉴 두 가지로 추려 줘서 고르기 쉬웠어요.'], [4, '주니', '주문 전에 가격을 다시 확인해 줬어요.']],
  npc11: [[5, '수식은어려워', '계산기 커버까지 잘 챙겨서 돌려주셨어요.'], [5, '푸딩이', '반납 전에 먼저 연락 주셨어요.']],
  npc12: [[5, '필름한롤', '렌즈에 흠집 하나 없이 돌아왔어요.'], [4, '노을빛', '가격 조율이 조금 길었지만 약속은 잘 지켰어요.'], [5, '바다소리', '배터리도 충전해서 반납해 주셨어요.']],
  npc13: [[5, '구름빵', '쉬는 시간에 바로 가지러 오셨어요.'], [4, '쪼꼬미', '반납 장소 확인이 조금 늦었어요.']],
  npc14: [[5, '책갈피', '책에 필기 없이 깨끗하게 쓰셨어요.'], [5, '달빛산책', '약속보다 일찍 돌려주셨어요.'], [5, '라일락', '책 모서리까지 깨끗했어요.']],
  npc15: [[5, '뚝딱이', '공구 개수를 같이 확인해서 안심됐어요.'], [4, '공대고양이', '필요한 규격을 미리 알려 줬어요.']],
  npc16: [[5, '깃털공', '라켓 손잡이까지 닦아서 가져오셨어요.'], [4, '오렌지주스', '경기가 길어져서 미리 연락을 주셨어요.'], [5, '코트한바퀴', '셔틀콕도 빠짐없이 챙겨 주셨어요.']],
  npc17: [[5, '잔디밭', '돗자리 흙을 다 털고 접어 주셨어요.'], [5, '토리토리', '제가 있는 곳까지 반납하러 와 주셨어요.']],
  npc18: [[5, '봄날의기타', '기타를 케이스에 잘 넣어 오셨어요.'], [5, '윤슬', '피크까지 잊지 않고 돌려주셨네요.'], [5, '네잎클로버', '연습 끝나고 바로 연락이 왔어요.']],
  npc19: [[5, '우산깜빡', '우산을 말려서 가져다주셨어요.'], [4, '빗방울', '시간은 정확했는데 장소를 다시 물어봐야 했어요.']],
  npc20: [[5, '발표끝', '발표 끝나자마자 젠더를 돌려주셨어요.'], [5, '해솔', '다른 반납 장소도 제안해 주셔서 편했어요.'], [4, '모닝커피', '연결 단자를 미리 확인해 주셨어요.']],
  npc21: [[5, '새벽공부', '계산기 각도 설정법까지 알려 주셨어요.'], [5, '키위새', '허브 단자가 전부 잘 작동했어요.'], [5, '조립중', '드라이버 비트가 크기별로 정리돼 있었어요.']],
  npc22: [[5, '여름비', '갑자기 비가 왔는데 우산 덕분에 살았어요.'], [5, '피크닉', '돗자리가 깨끗하고 넓었어요.']],
  npc23: [[5, '한컷만', '삼각대 리모컨 연결을 직접 보여 주셨어요.'], [4, '초점잡는중', '조명 밝기 조절이 쉬웠어요.'], [5, '라떼한잔', '수신기 위치를 미리 알려 주셔서 좋았어요.']],
  npc24: [[5, '점프슛', '운동 전에 장비 상태를 같이 확인했어요.'], [4, '북극곰', '체육관 앞에서 금방 찾았어요.']],
  npc25: [[5, '전력질주', '보조배터리가 완충돼 있어서 하루 종일 썼어요.'], [5, '초록사과', '노트북 충전 규격을 먼저 확인해 주셨어요.'], [5, '고래구름', '마우스가 조용해서 도서관에서 잘 썼어요.']],
  npc26: [[5, '한페이지', '교재 필기 상태가 설명과 같았어요.'], [5, '복숭아티', '독서대가 두꺼운 책도 잘 잡아 줘요.'], [4, '별헤는밤', '튜너 쓰는 법까지 알려 주셔서 감사해요.']],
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
      const samples = x.npc && Object.hasOwn(npcFeedback, k)
        ? npcFeedback[k].map(([stars, nickname, text]) => ({ stars, nickname, text }))
        : []
      const score = scores.get(k) || { sum: 0, count: 0 }
      const count = score.count + samples.length
      const sum = score.sum + samples.reduce((total, r) => total + r.stars, 0)
      users[k] = {
        name: x.name,
        ...(x.deleted && {deleted:true}),
        ...(x.npc && { npc: true, samples }),
        avatar: x.avatar || '',
        verified: x.verified,
        ...(x.guest && { guest:true }),
        score: count ? (sum / count).toFixed(1) : null,
      }
    }
    if (!demo && !me?.verified && !me?.guest)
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
        .filter((p) => (!p.deleted && !p.booking) || p.members.includes(u) || (p.archived && p.offers.includes(u)))
        .map((p) => {
          const inside = p.members.includes(u),
            host = p.host === u
          const { account, paid, offers, checks, terms, proof, key, ...pub } = p
          const inactive = p.kind === 'rent' && p.stage === 'open' && !p.npc &&
            (host ? offers.length > 0 && offers.every(k => exitedBy(p,k)) : !!exitedBy(p,u))
          return {
            ...pub,
            ...(p.kind==='food' && !p.npc && {split:inside
              ? Bill.settlement(p,state.previews || state.messages) : Bill.plan(p)}),
            ...(inactive ? { inactive: true } : {}),
            account: inside && (paymentOwner(p) === u || p.stage === 'pay') ? account : null,
            paid: inside && (host || p.kind === 'rent') ? paid : inside ? { [u]: paid[u] } : {},
            offers: host ? offers.filter(k => !exitedBy(p,k)) : offers.filter((x) => x === u),
            checks: inside ? checks : [],
            terms: inside ? terms : null,
            proof: inside ? proof : null,
          }
        }),
      messages: state.messages.filter((m) =>
        m.at > clearedAt(me, roomId(m.pid, m.room)) &&
        state.posts.some((p) => p.id === m.pid && roomKeys(p, u).includes(m.room) && exitedBy(p,m.room) !== u &&
          !(p.npc && done(p) && clearedAt(me,roomId(m.pid,m.room)))),
      ),
      alerts: state.alerts.filter((a) => a.to === u).slice(0, 100),
      reports: state.reports.filter((r) => admin(u) || r.from === u),
    }
  }
  function fields(b) {
    const food = b.kind === 'food'
    const thumbnail = listingImage(b.thumbnail)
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
        photo: thumbnail ||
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
      photo: thumbnail ||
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
        check((me.verified || me.guest) && typeof b.avatar === 'string' && b.avatar.length <= 16384 &&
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
    check(me.verified || me.guest, '로그인이 필요해요.', 403)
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
    check(p && (!p.deleted || (p.archived && ['readChat','clearChat'].includes(a))), '삭제되었거나 찾을 수 없는 글이에요.', 404)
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
    if (['proposeSplit','approveSplit','declineSplit'].includes(a)) {
      check(food && inside && !p.npc && p.revision===b.revision, '정산 조건을 다시 확인해 주세요.',409)
      const s = Bill.settlement(p,state.previews || state.messages)
      const m = Bill.entry(p,s,u,b)
      state.messages.push(m)
      notify(p.members,p,p.title+' · '+me.name+'님의 '+m.text.split(' · ')[0],u,'')
      return
    }
    if (a === 'chat' || a === 'readChat' || a === 'clearChat') {
      const room = food ? '' : host ? b.room : u
      check(roomKeys(p, u).includes(room) && (b.room ?? room) === room, '대화에 참여할 수 없어요.')
      if (a === 'clearChat') {
        const id = roomId(p.id, room)
        const history = state.previews || state.messages
        const latest = history.reduce((at,m) => m.pid === p.id && m.room === room &&
          m.at > clearedAt(me,id) ? Math.max(at,m.at) : at, p.created)
        check(b.room === room && b.revision === p.revision && b.at === latest,
          '대화가 변경됐어요. 다시 확인해 주세요.', 409)
        if (!closed(p,room)) {
          const inquiry = !p.npc && !food && is('open')
          if (!p.npc) {
            if (p.stockId && is('pay','handoff','using','return')) {
              const stock = posts.find(x => x.id === p.stockId)
              check(stock?.lend && stock.host === owner)
              changeSlot(stock,p,false)
            }
            p.closedRooms = { ...p.closedRooms, [room || 'party']: u }
            notify(food ? p.members : [p.host,room], p,
              p.title + ' · ' + me.name + '님이 대화를 나갔어요. ' + (inquiry ? '문의가' : '거래가') + ' 종료됐어요.', u, room)
          }
          if (!inquiry) p.stage = 'cancel'
          p.revision++
        }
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
      check(!food && host && open && p.offers.includes(b.target) && !exitedBy(p,b.target) && !blocked(u, b.target))
      p.members.push(b.target)
      p.stage = 'terms'
      tell('거래 상대가 결정됐어요.', p.offers)
    } else {
      check(inside, '참여자만 이용할 수 있어요.', 403)
      const split = food && Bill.settlement(p,state.previews || state.messages)
      const amount = food ? Bill.due({...p,split},u) : p.price + p.deposit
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
            // The borrower accepts the lender's proposal without reading the account.
            // Firestore independently checks that a paid agreement has a valid account.
            !food && is('agree') && (host || p.account || !amount) && p.at > Date.now(),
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
            is('pay') && payer && !p.paid[u] && amount != null && amount === b.amount,
            '송금 금액이나 상태를 확인해 주세요.',
          )
          if (food && b.splitSeq!=null) check(b.splitSeq===split.seq,'정산 내역이 바뀌었어요.',409)
          if (food && !split.locked && split.epoch) {
            state.messages.push(Bill.entry(p,split,u,{action:a,epoch:split.epoch,seq:split.seq}))
          }
          p.paid[u] = 'sent'
          tell('송금 내역을 확인해 주세요.', [food ? p.host : owner])
          break
        case 'received':
        case 'reject':
          check(!food || (split.amounts && !split.pending), '정산을 먼저 완료해 주세요.')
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
