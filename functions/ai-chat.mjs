// Admin SDK reads do not run Firestore rules. Mirror canChat before reading any messages.
export async function chatSource(db, uid, { task, pid, room, mid }) {
  const post = db.collection('posts').doc(pid)
  return db.runTransaction(async (tx) => {
    const p = (await tx.get(post)).data()
    if (!p || p.deleted || p.id !== pid || !Array.isArray(p.members)) return null
    if (p.kind === 'food') {
      if (room !== '' || !p.members.includes(uid) || task !== 'translate') return null
    } else if (p.kind === 'rent') {
      if (!room || !Array.isArray(p.offers) || !p.offers.includes(room) ||
          (uid !== p.host && uid !== room)) return null
      if (task === 'terms' && (p.members[1] !== room || !['terms', 'agree', 'pay'].includes(p.stage)))
        return null
    } else return null

    const messages = post.collection('rooms').doc(room || 'party').collection('messages')
    const valid = (m) => m && !m.event && m.pid === pid && m.room === room && m.host === p.host &&
      (p.kind === 'food' ? p.members.includes(m.from) : [p.host, room].includes(m.from)) &&
      Number.isSafeInteger(m.at) && typeof m.text === 'string' && m.text.trim() && m.text.length <= 600
    if (task === 'translate') {
      const message = (await tx.get(messages.doc(mid))).data()
      return valid(message) && message.id === mid ? [message] : null
    }
    // Bound reads even when the room contains system events. Never read payment or profile fields.
    const recent = await tx.get(messages.orderBy('at', 'desc').limit(24))
    return recent.docs.map((doc) => doc.data()).filter(valid).slice(0, 12).reverse()
  }, { readOnly: true })
}
