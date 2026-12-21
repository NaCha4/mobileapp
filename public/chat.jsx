const openChat = (chat) => go('chat/' + chat.pid + '/' + chat.room)
const chatPeer = (chat, p, u) => p.host === u ? chat.room : p.host
const chatTitle = (chat, p, { u, users }) => p.archived ? '삭제된 사용자' : p.npc ? p.npcName : chat.room
  ? users[chatPeer(chat, p, u)]?.name || '대여 문의'
  : p.title + ' · ' + p.members.length + '명'
const chatStatus = (c, p) => c.exitedBy ? '거래 종료' : p.npc && p.stage === 'open' ? '조건 협의 중' : c.room && c.closed && p.members[1] !== c.room
  ? '문의 종료' : c.room && p.stage === 'open' ? '대여 문의' : status(p)

function chatText(m, p, users) {
  if (!m) return p.kind === 'food' ? '파티원과 대화를 시작해 보세요.' : '대여 조건을 이야기해 보세요.'
  const name = users[m.from]?.name || '한양인'
  if (p.archived && m.event === 'join') return name + '님이 참여했어요.'
  switch (m.event) {
    case 'join':
      if (m.room) return name + '님이 대여를 제안했어요.'
      return name + '님이 참여했어요.' + (m.stage === 'pay' ? ' 모두 모였어요. 정산 금액을 확인해 주세요.' : '')
    case 'choose': return '거래 상대가 정해졌어요. 대여 조건을 확인해 주세요.'
    case 'received': return '모두 입금했어요. 파티장이 주문할 차례예요.'
    case 'order': return '주문이 인증됐어요.' + (m.eta ? ' 배달 예정 · ' + m.eta : '')
    case 'pickup': return '수령 안내' + (p.notice ? ' · ' + p.notice : '가 도착했어요.')
    default: return m.text
  }
}

function clearChatPrompt(chat) {
  return {
    action: 'clearChat', title: '대화를 삭제할까요?',
    text: chat.closed ? '내 채팅 목록에서 이 방을 지워요. 종료된 거래 기록은 유지돼요.'
      : chat.npc ? '이 거래를 종료하고 내 채팅 목록에서 지워요. 예약한 시간도 해제돼요.'
      : chat.inquiry ? '이 문의를 종료하고 내 채팅 목록에서 지워요. 상대방에게 퇴장을 알리고 다른 문의는 유지해요.'
      : (chat.group ? '파티원 모두의 거래가 종료돼요. ' : '거래가 종료돼요. ') +
        '내 채팅 목록에서 지우고 상대방에게 퇴장을 알려요. 환불이나 물품 반납은 자동으로 처리되지 않아요.',
    pid: chat.pid, room: chat.room, at: chat.at, revision: chat.revision,
  }
}

function ClearChatButton({ chat }) {
  const { show, chatUnavailable = [] } = useApp()
  if (!chat.at || (chat.closed && chat.clearedAt && !chat.last) || chatUnavailable.includes(chat.id)) return null
  return <button type="button" className="clear-chat" onClick={() => show(clearChatPrompt(chat))}>대화 삭제</button>
}

function SwipeChat({ chat, open, reveal, disabled, children }) {
  const { show } = useApp()
  const gesture = ref(null)
  const [offset, slide] = use(null)
  const width = 68 // Slide the 54px thumbnail and its 14px gap out of view.
  function start(e) {
    if (!e.isPrimary || e.button !== 0 || disabled) return
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e) {
    const g = gesture.current
    if (g?.id !== e.pointerId) return
    const dx = e.clientX - g.x, dy = e.clientY - g.y
    if (!g.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    if (g.axis === 'x') slide(Math.max(0, Math.min(width, (open ? width : 0) - dx)))
  }
  function finish(e) {
    const g = gesture.current
    if (g?.id !== e.pointerId) return
    g.id = null
    slide(null)
    if (e.type === 'pointerup' && g.axis === 'x') {
      const dx = e.clientX - g.x
      reveal((open ? dx < 26 : dx < -36) ? chat.id : null)
    }
  }
  return (
    <div className="chat-swipe" data-open={open} style={{ '--reveal': width + 'px' }}>
      <div className="chat-track" style={offset == null ? undefined :
        { transform: 'translateX(-' + offset + 'px)', transition: 'none' }}>
        <button type="button" className="chat-row" onPointerDown={start} onPointerMove={move}
          onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
          onDragStart={e => e.preventDefault()}
          onKeyDown={e => { if (!disabled && e.key === 'Delete') reveal(chat.id) }}
          onClick={e => {
            if (e.detail && gesture.current?.axis) return
            if (open) reveal(null)
            else openChat(chat)
          }}>
          {children}
        </button>
        {!disabled && <button type="button" className="swipe-delete" disabled={!open} aria-hidden={!open}
          onClick={() => { reveal(null); show(clearChatPrompt(chat)) }}>
          <I n="Trash2" s={21} />삭제
        </button>}
      </div>
    </div>
  )
}

function ActivityChat({ post }) {
  const { chats, show, users, u } = useApp()
  const rooms = chats.filter((c) => c.pid === post.id && !(c.closed && c.clearedAt && !c.last))
  if (!rooms.length) return null
  const active = rooms.filter((c) => !c.closed)
  const direct = rooms.length === 1 ? rooms[0] : active.length === 1 ? active[0] : null
  const previous = active.filter(c => c.clearedAt && !c.last)
  return (
    <>
    {previous.map(c => <button key={c.id} className="activity-chat flex" onClick={() => show(clearChatPrompt(c))}>
      <I n="Trash2" s={17} />
      {c.room && users[chatPeer(c,post,u)]?.name} 삭제한 대화의 거래 종료
    </button>)}
    {rooms.length > previous.length &&
    <button className="activity-chat flex" onClick={() => direct ? openChat(direct) : go('chats/' + post.id)}>
      <I n="MessageCircle" s={17} />
      {direct ? (direct.room ? '거래 채팅' : '파티 채팅') : '문의 채팅 ' + rooms.length + '개'}
      <ChatBadge count={direct ? direct.unread : rooms.reduce((n, c) => n + c.unread, 0)} />
    </button>}
    </>
  )
}

function Inbox() {
  const data = useApp()
  const { posts, pid, chats, users, u, chatUnavailable = [] } = data
  const [query, search] = useScreenValue('query',''), [kind, filter] = useScreenValue('kind','all'), [archive, toggle] = useScreenValue('archive',false)
  const [revealed, reveal] = use(null)
  effect(() => {
    if (!revealed) return
    function outside(e) {
      if (!e.target.closest('.chat-swipe[data-open="true"]')) reveal(null)
    }
    function escape(e) { if (e.key === 'Escape') reveal(null) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [revealed])
  effect(() => reveal(null), [query, kind, archive])
  const byId = new Map(posts.map((p) => [p.id, p]))
  const matching = chats.filter((c) => {
    if (c.clearedAt && !c.last) return false
    const p = byId.get(c.pid)
    if (!p || (pid && pid !== c.pid) || (kind !== 'all' && p.kind !== kind)) return false
    const names = c.room ? chatTitle(c, p, data) : p.members.map((id) => users[id]?.name).join(' ')
    return matchesQuery(query, [p.title, names, p.place, p.items])
  })
  const archived = c => c.closed && !(c.unread && byId.get(c.pid).lost)
  const active = matching.filter(c => !archived(c))
  const closed = matching.filter(archived)
  const list = archive ? closed : active
  return (
    <div className="narrow inbox">
      <div className="search">
        <I n="Search" s={20} />
        <input type="search" aria-label="채팅 검색" placeholder="제목, 장소, 닉네임 검색"
          value={query} onChange={(e) => search(e.target.value)} />
      </div>
      <Tabs choices={{ all: '전체', food: '반띵', rent: '대여' }} value={kind} set={filter} />
      {archive && <button className="archive-link flex" onClick={() => toggle(false)}>
        <I n="ChevronLeft" s={17} /> 진행 중인 채팅
      </button>}
      {list.map((c) => {
        const p = byId.get(c.pid)
        const peer = users[chatPeer(c, p, u)]
        return (
          <SwipeChat key={c.id} chat={c} open={revealed === c.id} reveal={reveal}
            disabled={!c.at || chatUnavailable.includes(c.id)}>
            {p.archived ? <Avatar user={users[p.host] || {name:'삭제된 사용자'}} /> :
              c.room && peer ? <Avatar user={peer} /> : <Picture x={p} />}
            <span className="grow">
              <span className="flex">
                <b>{chatTitle(c, p, data)}</b>
                <small className="end">{date(c.at).replace('오늘 ', '')}</small>
              </span>
              <span className="flex">
                <span className="preview">{c.exitedBy ? '상대방이 대화를 나갔어요.' : chatUnavailable.includes(c.id) ? '대화를 불러오지 못했어요.' : chatText(c.last, p, users)}</span>
                <ChatBadge count={c.unread} />
              </span>
              <span className="chat-caption"><strong>{c.room ? '대여' : '반띵'}</strong>
                {c.room || p.npc ? p.title + ' · ' : ''}{chatStatus(c, p)}
              </span>
            </span>
          </SwipeChat>
        )
      })}
      {!list.length && <Empty icon="MessageCircle"
        title={query ? '검색 결과가 없어요' : archive ? '종료된 채팅이 없어요' : '진행 중인 채팅이 없어요'}
        sub={query || kind !== 'all' ? <button className="accent reset-search" onClick={() => {
          search('')
          filter('all')
        }}>검색어와 필터 초기화</button> : !archive && '반띵에 참여하거나 대여를 제안하면 채팅이 시작돼요.'} />}
      {!archive && closed.length > 0 && (
        <button className="archive-link flex" onClick={() => toggle(true)}>
          <I n="Archive" s={18} /> 종료된 채팅 {closed.length}
          <ChatBadge count={closed.reduce((n, c) => n + c.unread, 0)} />
          <I n="ChevronRight" s={17} />
        </button>
      )}
    </div>
  )
}

function ChatDealActions() {
  const { p, show } = useApp()
  const [open, setOpen] = use(false)
  const sides = foodParts(p).sides
  const canReview = p.npc && p.stage === 'done' && !p.reviews.length
  if (!sides.length && !canReview) return null
  return <>
    <div className="chat-deal-actions">
      {sides.length > 0 && <button type="button" className="chat-sides-toggle"
        aria-expanded={open} aria-controls="chat-sides" onClick={() => setOpen(!open)}>
        <I n="Utensils" s={16}/> 부가 음식 분배
        <span>{sides.length}개</span>
        <I n={open ? 'ChevronUp' : 'ChevronDown'} s={16}/>
      </button>}
      {canReview && <button type="button" className="chat-review"
        onClick={() => show({ action:'review', target:p.host, title:'거래 후기 남기기' })}>
        <I n="Star" s={17}/> 후기 남기기
      </button>}
    </div>
    {sides.length > 0 && <div id="chat-sides" hidden={!open} role="region" aria-label="부가 음식 분배 내역">
      <SideRows sides={sides}/>
    </div>}
  </>
}

function ChatDeal({ chat, sending }) {
  const { p, users, u, show } = useApp()
  const [expanded, toggle] = use(false)
  const inquiry = chat.room && p.stage === 'open'
  const choose = inquiry && !chat.closed && u === p.host && left(p) > 0
  const step = nextStep(p,u)
  effect(() => {
    if (p.lost || p.expired) show(null)
  }, [p.lost, p.expired])
  if (p.archived) return <div className="chat-deal"><b>삭제된 글</b><p>작성자가 계정을 삭제해 이전 대화만 볼 수 있어요.</p></div>
  return (
    <div className="chat-deal">
      <div className="flex">
        <button className="flex grow" onClick={() => go('detail/' + p.id)}>
          <Picture x={p} />
          <span className="grow">
            <b>{p.title}</b>
            <small>{p.stockId && (p.host===u ? '빌리기 · ' : '빌려주기 · ')}{chatStatus(chat, p)} · {p.kind==='food'?foodPrice(p,u,true):priceLabel(p)+' '+money(currentTerms(p).price)}</small>
          </span>
        </button>
        {choose && <button className="deal-toggle" onClick={() => show({
          action: 'choose', target: chat.room, title: users[chat.room].name + '님을 선택할까요?',
          text: '다른 분과의 문의는 종료돼요.',
        })}>상대 선택</button>}
      </div>
      <ChatDealActions key={'actions-' + p.id}/>
      {p.npc && !chat.closed && <NpcProgress key={p.id} sending={sending} />}
      {!inquiry && (!chat.room || p.members.includes(chat.room)) && (!p.npc || p.stage === 'done') && <DealSteps post={p} />}
      {!p.npc && !chat.closed && !inquiry && (
        <button className={'step-button' + (step.mine ? ' next' : '')} aria-expanded={expanded}
          aria-label={expanded ? '접기' : '거래 진행'} aria-description={step.text} onClick={() => toggle(!expanded)}>
          <b>{step.text}</b>
          <span>{expanded ? '접기' : '거래 진행'}<I n={expanded ? 'ChevronUp' : 'ChevronDown'} s={16} /></span>
        </button>
      )}
      {expanded && !chat.closed && !inquiry && (
        <div className="chat-progress">
          <Progress />
          {p.proof && <details><summary>주문 인증 보기</summary><Proof pid={p.id} /></details>}
        </div>
      )}
    </div>
  )
}

function Chat({ chat }) {
  const { p, u, users, run, messages, me, chatUnavailable = [] } = useApp()
  const [text, set] = use(''), [sending, wait] = use(false)
  const last = ref(), composer = ref()
  const list = messages.filter((m) => m.pid === p.id && m.room === chat.room)
  const latest = list.at(-1)
  const [outgoing, pendingText] = use('')
  effect(() => {
    if (outgoing) last.current?.scrollIntoView({block:'end'})
  }, [outgoing])
  const blocked = (chat.room ? [chatPeer(chat, p, u)] : p.members).some((id) => me.blocked.includes(id))
  const starters = p.kind === 'food'
    ? ['수령 장소를 자세히 알려 주실 수 있나요?', '몇 시쯤 주문할 예정인가요?']
    : p.host === u
      ? ['요청한 시간에 대여 가능하신가요?', '구성품과 상태를 알려 주실 수 있나요?']
      : ['안녕하세요, 대여 가능해요.', '만날 장소와 시간을 조율할까요?']
  effect(() => {
    if (!latest) return
    function read() {
      if (document.hidden) return
      last.current?.scrollIntoView({ block: 'end' })
      if (latest.at <= chat.seen) return
      // A receipt should never dismiss a transaction sheet or lock the send button.
      request({ action: 'readChat', pid: p.id, room: chat.room, mid: latest.id })
        .then(() => window.dispatchEvent(new Event('firebase-data')))
        .catch(() => {}) // The room may have changed before the receipt reached the server.
    }
    const frame = requestAnimationFrame(read)
    document.addEventListener('visibilitychange', read)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', read)
    }
  }, [latest?.id, chat.seen])
  if (chatUnavailable.includes(chat.id)) return <Empty title="대화를 불러올 수 없어요" icon="Lock" />
  return (
    <div className="narrow stack conversation">
      <ChatDeal chat={chat} sending={sending} />
      {!chat.closed && p.kind==='food' && !sending && (p.npc ? p.stage==='open' : p.stage==='pay') &&
        <SplitSummary p={p} controls compact/>}
      {!list.length && !outgoing && (chat.clearedAt || !chat.closed) &&
        <Empty title={chat.clearedAt ? '이전 대화를 삭제했어요' : '대화를 시작해 보세요'} icon="MessageCircle" />}
      {list.map((m) => m.event ? (
        <p className="chat-event" key={m.id}>{chatText(m, p, users)}</p>
      ) : (
        <div className={'bubble ' + (u === m.from ? 'mine' : '')} key={m.id}>
          <small>{users[m.from]?.name} · {date(m.at)}</small>
          {m.mockQuote && <small>모의 정산 · 자동 제안</small>}
          <p>{m.id?.startsWith('bill-') && m.text.startsWith('정산 제안 · ') ?
            m.text.split('\n').map((line,i)=><span key={i} style={{display:'block'}}>{line}</span>) : m.text}</p>
          {m.originalText && <details><summary>AI 답변 원문</summary>{m.originalText}</details>}
          {p.npc && m.translation && <details><summary>한국어 번역</summary>{m.translation}</details>}
          {!p.npc && !p.archived && aiReady() && <AiTranslation message={m} />}
        </div>
      ))}
      {outgoing && <><div className="bubble mine"><p>{outgoing}</p></div>
        <small role="status" className="npc-typing">{p.npcName}님이 입력 중…</small></>}
      {p.npc && !blocked && !chat.closed && !text && !sending && !list.length && p.stage === 'open' &&
        <div className="trade-places" role="group" aria-label="첫 메시지 예시">
          {(p.kind === 'food' ? ['아직 같이 시킬 분 구하세요?', starters[1]] : ['아직 필요하세요? 제가 빌려드릴 수 있어요!', starters[1]]).map(line =>
            <button key={line} onClick={() => { set(line); composer.current.focus() }}>{line}</button>)}
        </div>}
      {!p.npc && !blocked && !chat.closed && !text && !list.some(m => !m.event) && !(p.kind === 'food' && p.host === u) &&
        <div className="trade-places" role="group" aria-label="첫 메시지 예시">
          {starters.map(line => <button type="button" key={line} onClick={() => {
            set(line)
            composer.current.focus()
          }}>{line}</button>)}
        </div>}
      {chat.exitedBy && chat.exitedBy !== u && <p className="chat-event">상대방이 대화를 나갔어요. 거래가 종료됐어요.</p>}
      <div ref={last} className="chat-end" />
      {chat.closed || blocked ? (
        <div className="dock chat-closed">{p.lost || p.expired ? '모집이 마감됐어요.' : chat.closed ? '종료된 채팅이에요.' : '차단한 사용자와는 대화할 수 없어요.'}</div>
      ) : (
        <form className="dock" onSubmit={async (e) => {
          e.preventDefault()
          if (!text.trim() || sending) return
          wait(true)
          if (p.npc) { pendingText(text); set('') }
          const sent = await run('chat', { text, room: chat.room })
          if (p.npc) {
            pendingText('')
            if (!sent) set(current => current || text)
          } else if (sent) set((current) => current === text ? '' : current)
          wait(false)
        }}>
          <input ref={composer} value={text} aria-label="메시지 입력" placeholder="메시지 입력" enterKeyHint="send"
            maxLength={600} onChange={(e) => set(e.target.value)} />
          <Btn type="submit" aria-label="보내기" disabled={sending || !text.trim()}><I n="Send" /></Btn>
        </form>
      )}
    </div>
  )
}
