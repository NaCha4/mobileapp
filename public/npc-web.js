import { npcQuote } from './split.js?v=split1'

// Existing board posts and private trades contain a snapshot of the old name.
// Resolve by host ID without rewriting a member's history or Firestore data.
const nicknames = {
  npc01:'피자한쪽', npc02:'긱사냥', npc03:'campusfox', npc04:'학정새벽반',
  npc05:'복숭아소다', npc06:'가성비요정', npc07:'셔틀막차', npc08:'득근중',
  npc09:'구름사이', npc10:'밥부터', npc11:'납땜초보', npc12:'마감은내일',
  npc13:'지각직전', npc14:'문장수집가', npc15:'볼트한알', npc16:'스매시왕',
  npc17:'잔디위구름', npc18:'여덟마디', npc19:'알람다섯개', npc20:'발표전날',
  npc27:'떡볶이파', npc28:'룸메랑야식', npc29:'집중모드', npc30:'연습끝나고',
}
function displayPost(post) {
  const name = nicknames[post.host]
  return name && name !== post.npcName ? { ...post, npcName:name } : post
}

// Only merge AI data after the member's normal Firestore subscriptions are built.
// No virtual identity or private AI room is written to profiles, posts or rooms.
export function mergeNpc(state, uid, slots, deals) {
  const mine = new Map(deals.filter(d => d.owner === uid && d.history.length > 0).map(d => [d.pid, d]))
  const me = state.users[uid]
  const [, pid] = state.viewRoute.split('/')
  for (const { post:current, last } of slots) {
    const post = displayPost(current)
    state.users[post.host] = { name: post.npcName, npc:true, verified:false, blocked:[] }
    if (!mine.has(post.id)) state.posts.push(post)
    if (last && !mine.has(last.id) && (pid === last.id || me.likes.includes(last.id))) state.posts.push(displayPost(last))
  }
  for (const { post:saved, history, seen } of mine.values()) {
    const post = {...displayPost(saved)}
    // Reconstruct the mock quote from this user's persisted conversation only.
    // The simulation never writes amounts to the shared listing or payment data.
    let accepted=false
    const lines = history.map((m,i)=>{
      if (m.from===uid && m.text==='거래 수락했어요!') accepted=true
      if (accepted || m.from!==post.host || history[i-1]?.from!==uid) return m
      const quote = npcQuote(post,history[i-1].text)
      if (!quote) return m
      post.mockBill=quote
      const won = n => n.toLocaleString('ko-KR')+'원'
      const text=(quote.counter?'그 금액은 조금 어려워요. ':'')+
        '제가 '+won(quote.host)+', 그쪽이 '+won(quote.mine)+' 부담하는 건 어때요?'+
        (post.cap>2?' 나머지 '+(post.cap-2)+'명은 원래 금액 그대로예요.':'')
      return {...m, text, originalText:m.text, mockQuote:true}
    })
    const room = post.kind === 'food' ? '' : uid
    state.users[post.host] ??= { name: post.npcName, npc:true, verified:false, blocked:[] }
    const expired = post.stage === 'open' && post.at <= Date.now()
    state.posts.push(expired ? { ...post, stage:'cancel', expired:true } : post)
    me.chatReads[post.id + ':' + room] = seen
    state.previews.push(...lines)
    if (pid === post.id) state.messages.push(...lines)
  }
}

export function npcPayload(b) {
  const { action, pid, revision, mid, text, stars, price, deposit, items, place, at, end } = b
  const args = { task:'npc', action, pid }
  if (action === 'readChat') return { ...args, mid }
  args.revision = revision
  if (action === 'book') return { ...args, at, end }
  if (action === 'chat') return { ...args, text }
  if (action === 'review') return { ...args, text, stars }
  if (action === 'terms') return { ...args, price, deposit, items, place, at, end }
  return args
}
