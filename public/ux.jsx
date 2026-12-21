// These values live only in the current signed-in App, never in shared storage.
function useScreenValue(key, fallback) {
  const { session, route } = useApp()
  const id = route + '/' + key
  const [value, set] = use(() => session.screens.get(id) ?? fallback)
  return [value, next => {
    session.screens.set(id, next)
    set(next)
  }]
}

function BrowseSearchShortcut({ content }) {
  const button = ref()
  const [shown, show] = use(false)
  effect(() => {
    const search = content.current?.querySelector('.search')
    if (!search) return
    const header = button.current.closest('header')
    // The sticky header covers the top of the viewport, including the search field.
    let observer
    function observe() {
      observer?.disconnect()
      const height = header.offsetHeight
      observer = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1]
        show(entry.intersectionRatio < 0.001 && entry.boundingClientRect.top < height)
      }, { rootMargin: '-' + height + 'px 0px 0px', threshold: 0.001 })
      observer.observe(search)
    }
    const resize = new ResizeObserver(observe)
    resize.observe(header)
    return () => {
      resize.disconnect()
      observer?.disconnect()
    }
  }, [content])
  function focusSearch() {
    const input = content.current?.querySelector('input[type="search"]')
    input?.focus({ preventScroll: true })
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  return <button ref={button} type="button" className="icon browse-shortcut" title="검색" aria-label="검색"
    disabled={!shown} aria-hidden={!shown} onClick={focusSearch}>
    <I n="Search" />
  </button>
}

function rememberRecent(list, item) {
  if (!item) return
  const old = list.indexOf(item)
  if (old >= 0) list.splice(old, 1)
  list.unshift(item)
  if (list.length > 5) list.pop()
}

function SearchHistory({ search }) {
  const { session, posts, me } = useApp()
  const [, redraw] = use(0)
  const items = session.viewed.map(id => posts.find(p => p.id === id))
    .filter(p => p && !p.deleted && !me?.blocked.includes(p.host))
  if (!items.length && !session.recent.length) return null
  return <section className="search-history">
    <div className="heading"><h3>최근 기록</h3>
      <button className="muted" onClick={() => {
        session.recent.length = session.viewed.length = 0
        redraw(n => n + 1)
      }}>기록 지우기</button></div>
    {!!session.recent.length && <div className="history-chips">
      {session.recent.map(q => <button key={q} onClick={() => search(q)}><I n="History" s={15}/>{q}</button>)}
    </div>}
    {!!items.length && <div className="history-chips" role="group" aria-label="최근 본 글">
      {items.map(p => <button key={p.id} onClick={() => go('detail/' + p.id)}>
        <I n={p.kind === 'food' ? 'Utensils' : 'Package'} s={15}/>{p.title}
      </button>)}
    </div>}
  </section>
}

const categoryIcons = {
  전체: 'LayoutGrid', 피자: 'Pizza', 치킨: 'Drumstick', 버거: 'Sandwich', 일식: 'Fish',
  양식: 'Utensils', 샐러드: 'Salad', 전자기기: 'Cable', 학습용품: 'Calculator', 생활용품: 'Umbrella', 기타: 'Ellipsis',
}
function CategoryPicker({ kind, value, choose, close }) {
  const dialog = ref()
  React.useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    node.querySelector('[aria-pressed=true]')?.focus()
    return () => node.close()
  }, [])
  return <dialog ref={dialog} className="category-sheet" aria-labelledby="category-title"
    onCancel={close} onClick={e => { if (e.target === dialog.current) close() }}>
    <div className="sheet">
      <Icon n="X" label="닫기" onClick={close} />
      <h2 id="category-title">카테고리 선택</h2>
      <div className="category-grid">
        {['전체', ...cats[kind]].map(name =>
          <button type="button" key={name} aria-pressed={value === name} onClick={() => choose(name)}>
            <I n={categoryCatalog[kind][name]?.icon || categoryIcons[name]} s={23} />
            {name}
          </button>)}
      </div>
    </div>
  </dialog>
}

// One role-aware description is shared by the home, activity and chat screens.
// Links open the existing action/confirmation flow. They never submit a transaction.
function npcStep(p) {
  const [action, text] = ({
    open: p.suggestion ? ['accept','거래 수락'] : [null,'채팅으로 조건 협의'],
    pickup: ['confirm','음식 수령 확인'],
    handoff: ['confirm',p.npcLender ? '물품 수령 확인' : '물품 전달 확인'],
    using: ['return',p.npcLender ? '반납하기' : '반납 요청'],
    return: ['confirm',p.npcLender ? '반납 완료 확인' : '반납 확인'],
  })[p.stage] || [null,status(p)]
  return { action, text, mine: !!action }
}
function stockStatus(p) {
  if (p.deleted) return '삭제됨'
  if (p.paused) return '일시 중지'
  if (left(p) < 1) return '기간 종료'
  if (p.slots.some(s => s.at <= Date.now() && s.end > Date.now())) return '예약 시간 중'
  return p.slots.length ? '예약 있음' : '대여 가능'
}
function nextStep(p, u) {
  if (p.npc) return npcStep(p)
  const host = p.host === u
  const food = p.kind === 'food'
  const payer = food ? !host : host
  const checked = p.checks?.includes(u)
  const waiting = text => ({ text, mine: false })
  const act = text => ({ text, mine: true })
  if (!p.members.includes(u)) return waiting(p.stage === 'open' && left(p) > 0 ? '대여 문의 중' : '문의 종료')
  switch (p.stage) {
    case 'open':
      if (left(p) < 1) return host ? act('지난 모집 일정 확인') : waiting('모집 마감')
      if (!food && p.offers.length) return act('대여 문의 ' + p.offers.length + '건 확인')
      return waiting(food ? (p.cap - p.members.length) + '명 더 모집 중' : '대여 문의 대기')
    case 'terms': return act('대여 조건 제안')
    case 'agree':
      if (!p.account && (p.price || p.deposit) && !host) return act('입금 계좌 등록')
      return checked ? waiting('상대방 확인 대기') : act('대여 조건 확인')
    case 'pay':
      if (food && p.split && (!p.split.amounts || p.split.pending)) return act('정산 금액 협의')
      if (food && payer && Bill.due(p,u)===0 && !p.paid[u]) return act('0원 부담 확인')
      if (payer) return p.paid[u] ? waiting(p.paid[u] === 'ok' ? '나머지 입금 대기' : '입금 확인 대기')
        : act(money(food ? Bill.due(p,u) : p.price + p.deposit) + ' 송금 안내')
      return Object.values(p.paid).includes('sent') ? act('입금 내역 확인') : waiting('송금 대기')
    case 'order': return host ? act('주문 내역 인증') : waiting('주문 인증 대기')
    case 'delivery': return host ? act('수령 안내 보내기') : waiting('수령 안내 대기')
    case 'pickup': case 'handoff': case 'return':
      return checked ? waiting('상대방 확인 대기') : act({ pickup: '음식 수령 확인', handoff: '물품 전달 확인', return: '반납 상태 확인' }[p.stage])
    case 'using': return host ? act(date(p.end) + '까지 반납') : waiting(date(p.end) + ' 반납 예정')
    case 'deposit': return host ? waiting('보증금 반환 대기') : act('보증금 반환하기')
    case 'returned': return host ? act('보증금 수령 확인') : waiting('보증금 수령 대기')
    case 'refund': return checked || (payer && !p.paid[u]) ? waiting('환불 처리 중') : act(payer ? '환불 수령 확인' : '환불 송금 확인')
    default: return waiting(status(p))
  }
}

function DealSteps({ post: p }) {
  const food = p.kind === 'food'
  if (['cancel','refund'].includes(p.stage)) return <div className="deal-exception" data-tone={statusTone(p)}>{status(p)}</div>
  const labels = food ? ['모집','입금','주문','수령','완료'] : ['협의','입금','전달','대여','반납','완료']
  const index = food ? {open:0,pay:1,order:2,delivery:2,pickup:3,done:4}[p.stage]
    : {open:0,terms:0,agree:0,pay:1,handoff:2,using:3,return:4,deposit:4,returned:4,done:5}[p.stage]
  return <ol className="deal-steps" aria-label="거래 단계" data-tone={p.stage === 'open' ? undefined : statusTone(p)}>
    {labels.map((label,i) => p.npc && label === '입금' ? null : <li key={label} aria-current={index === i ? 'step' : undefined}
      className={i < index ? 'past' : ''}><span/>{label}</li>)}
  </ol>
}

function reviewDue(p, u) {
  return p.stage === 'done' && p.members.includes(u)
    ? p.members.filter(id => id !== u && !p.reviews.some(r => r.from === u && r.to === id)).length : 0
}

function ExtraFields({ kind, reveal, children }) {
  const node = ref()
  React.useLayoutEffect(() => {
    if (reveal) node.current.open = true
  }, [reveal])
  return <details className={'extra-fields ' + kind} ref={node}>{children}</details>
}

// Coordinates are percentages of the displayed image, independent of screen size.
function adjustCrop(bounds, handle, dx, dy) {
  const [l,t,r,b] = bounds
  const clamp = (n,min,max) => Math.max(min, Math.min(n,max))
  if (handle === 'move') {
    const x = clamp(l + dx, 0, 100 - (r-l))
    const y = clamp(t + dy, 0, 100 - (b-t))
    return [x,y,x+(r-l),y+(b-t)]
  }
  return [
    handle.includes('w') ? clamp(l+dx,0,r-5) : l,
    handle.includes('n') ? clamp(t+dy,0,b-5) : t,
    handle.includes('e') ? clamp(r+dx,l+5,100) : r,
    handle.includes('s') ? clamp(b+dy,t+5,100) : b,
  ]
}

function ReceiptCrop({ file, cancel, confirm }) {
  const dialog = ref(), img = ref()
  const drag = ref(null)
  const [bounds, set] = use([0,0,100,100])
  const [left,top,right,bottom] = bounds
  const [ready, loaded] = use(false), [error, warn] = use(''), [working, wait] = use(false)
  const active = ref(true)
  effect(() => {
    const url = URL.createObjectURL(file), node = dialog.current
    active.current = true
    img.current.src = url
    node.showModal()
    return () => {
      active.current = false
      node.close()
      URL.revokeObjectURL(url)
    }
  }, [file])
  function startDrag(e) {
    if (working || drag.current || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const { width, height } = img.current.getBoundingClientRect()
    drag.current = { id:e.pointerId, handle:e.target.dataset.handle || 'move',
      x:e.clientX, y:e.clientY, bounds, width, height }
  }
  function dragBox(e) {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    set(adjustCrop(d.bounds,d.handle,(e.clientX-d.x)*100/d.width,(e.clientY-d.y)*100/d.height))
  }
  function endDrag(e) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  function adjustEdge(e) {
    const delta = { ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1, Home:-100, End:100 }[e.key]
    if (!delta || working) return
    e.preventDefault()
    set(adjustCrop(bounds,e.currentTarget.dataset.handle,delta,delta))
  }
  async function submitCrop() {
    if (!ready || working || drag.current) return
    if (!left && !top && right === 100 && bottom === 100) return confirm(file)
    wait(true)
    try {
      const source = img.current
      const x = Math.ceil(source.naturalWidth * left / 100)
      const y = Math.ceil(source.naturalHeight * top / 100)
      const w = Math.floor(source.naturalWidth * right / 100) - x
      const h = Math.floor(source.naturalHeight * bottom / 100) - y
      if (w < 1 || h < 1) throw Error()
      const scale = Math.min(1, 2600 / Math.max(w,h))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      canvas.getContext('2d').drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height)
      const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .95))
      if (!image) throw Error()
      if (active.current) confirm(image)
    } catch {
      warn('잘라낼 영역을 조금 더 넓게 잡아 주세요.')
      wait(false)
    }
  }
  const area = {left:left+'%',top:top+'%',right:100-right+'%',bottom:100-bottom+'%'}
  return <dialog className="receipt-crop" ref={dialog} onCancel={cancel} aria-labelledby="crop-title">
    <div className="sheet stack">
      <Icon n="X" label="닫기" onClick={cancel}/>
      <h2 id="crop-title">주문 사진 확인</h2>
      <small>테두리를 끌어 크기를 바꾸고 안쪽을 끌어 옮겨요.</small>
      <div className="crop-frame">
        <img ref={img} draggable={false} alt="선택한 주문 화면" onLoad={() => loaded(true)}
          onError={() => warn('사진을 열지 못했어요. 다른 파일을 선택해 주세요.')}/>
        {ready && <>
          <div className="crop-mask" aria-hidden="true"><i style={area}/></div>
          <div className="crop-box" style={area} role="group" aria-label="주문 사진 선택 영역"
            onPointerDown={startDrag} onPointerMove={dragBox} onPointerUp={endDrag}
            onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
            {['w','n','e','s'].map((edge,i) => (
              <span key={edge} data-handle={edge} role="slider" tabIndex={0}
                aria-label={['왼쪽','위','오른쪽','아래'][i]+' 테두리'}
                aria-orientation={i%2 ? 'vertical' : 'horizontal'}
                aria-valuemin={i<2 ? 0 : bounds[i-2]+5} aria-valuemax={i<2 ? bounds[i+2]-5 : 100}
                aria-valuenow={bounds[i]} aria-valuetext={Math.round(bounds[i])+'%'} onKeyDown={adjustEdge}/>
            ))}
            {['nw','ne','se','sw'].map(corner => <span key={corner} data-handle={corner} aria-hidden="true"/>)}
          </div>
        </>}
      </div>
      <small>{aiReady() ? '밝은 영역만 외부로 전송해요.' : '이 기기에서 밝은 영역만 읽어요.'} 주소·연락처·결제 정보는 제외해 주세요.</small>
      {error && <small role="alert" className="trade-warning">{error}</small>}
      <div className="flex">
        <Btn kind="sub" disabled={!ready || working} onClick={() => set([0,0,100,100])}>원본으로</Btn>
        <Btn disabled={!ready || working} onClick={submitCrop}>선택 영역 읽기</Btn>
      </div>
    </div>
  </dialog>
}
function priorityDeals(posts, u) {
  return posts.filter(p => !p.deleted && !p.inactive && !ended(p) && p.members.includes(u) && nextStep(p,u).mine)
    .sort((a,b) => (a.stage === 'using' ? a.end : a.at) - (b.stage === 'using' ? b.end : b.at))
}
function ActionLink({ post }) {
  const { u } = useApp()
  const step = nextStep(post,u)
  return <button className="action-link" onClick={() => go('detail/' + post.id)}>
    <span><b>{step.text}</b><small>{post.title}</small></span><I n="ChevronRight" s={19}/>
  </button>
}
