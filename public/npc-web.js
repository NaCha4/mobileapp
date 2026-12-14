// Only merge AI data after the member's normal Firestore subscriptions are built.
// No virtual identity or private AI room is written to profiles, posts or rooms.
export function mergeNpc(state, uid, slots, deals) {
  const mine = new Map(deals.filter(d => d.owner === uid && d.history.length > 0).map(d => [d.pid, d]))
  const me = state.users[uid]
  const [, pid] = state.viewRoute.split('/')
  for (const { post, last } of slots) {
    state.users[post.host] = { name: post.npcName, npc:true, verified:false, blocked:[] }
    if (!mine.has(post.id)) state.posts.push(post)
    if (last && !mine.has(last.id) && (pid === last.id || me.likes.includes(last.id))) state.posts.push(last)
  }
  for (const { post, history, seen } of mine.values()) {
    const room = post.kind === 'food' ? '' : uid
    state.users[post.host] ??= { name: post.npcName, npc:true, verified:false, blocked:[] }
    const expired = post.stage === 'open' && post.at <= Date.now()
    state.posts.push(expired ? { ...post, stage:'cancel', expired:true } : post)
    me.chatReads[post.id + ':' + room] = seen
    state.previews.push(...history)
    if (pid === post.id) state.messages.push(...history)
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
