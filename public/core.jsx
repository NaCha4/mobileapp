const { useState: use, useEffect: effect, useRef: ref, useContext, createContext } = React
const ctx = createContext(null),
  useApp = () => useContext(ctx)
const nav = [
  ['home', 'House', '홈'],
  ['food', 'Pizza', '반띵'],
  ['rent', 'Package', '대여'],
  ['chats', 'MessageCircle', '채팅'],
  ['activity', 'UserRound', '내 활동'],
]
const titles = {
  home: '홈',
  food: '음식 반띵',
  rent: '물품 대여',
  inventory: '내 물건 관리',
  activity: '내 활동',
  search: '검색',
  alerts: '알림',
  likes: '찜한 글',
  profile: '내 프로필',
  settings: '설정',
  account: '계정 정보',
  banks: '입금 계좌 관리',
  blocked: '차단 사용자 관리',
  reviews: '받은 거래 후기',
  listings: '작성한 모집 글',
  login: '학교 이메일 인증',
  admin: '운영 관리',
  reports: '신고 내역',
  chat: '채팅',
  chats: '채팅',
}
const stages = {
  open: '모집 중',
  terms: '조건 협의',
  agree: '동의 대기',
  pay: '입금 대기',
  order: '주문 가능',
  delivery: '배달 중',
  pickup: '수령 확인',
  handoff: '전달 확인',
  using: '대여 중',
  return: '반납 확인',
  deposit: '보증금 반환',
  returned: '반환 확인',
  done: '거래 완료',
  cancel: '취소됨',
  refund: '환불 확인',
}
// Keep the picker, filters, text suggestions and fallback artwork on one list.
const categoryCatalog = {
  food: {
    피자: { match: /피자|pizza/i },
    치킨: { match: /치킨(?!버거)|닭강정|후라이드|chicken/i },
    버거: { match: /버거|맥도날드|맘스터치|burger/i },
    일식: { match: /일식|초밥|스시|돈[까가]스|라멘|우동|규동|가츠동/ },
    양식: { match: /양식|파스타|리조또|스파게티|스테이크/ },
    샐러드: { match: /샐러드|포케|샐러디/ },
    한식: { match: /한식|찌개|국밥|비빔밥|제육|냉면|순두부/, icon: 'Soup' },
    분식: { match: /분식|떡볶이|엽떡|김밥|순대(?!국)|튀김|라면/, icon: 'CookingPot' },
    중식: { match: /중식|중국집|[짜자]장면?|짬뽕|탕수육|양꼬치|깐풍기/, icon: 'Soup' },
    마라탕: { match: /마라탕|마라[샹상]궈|꿔바로우/, icon: 'Flame' },
    아시안: { match: /아시안|쌀국수|팟타이|분짜|반미|태국음식|베트남음식|인도커리/, icon: 'CookingPot' },
    '족발·보쌈': { match: /족발|보쌈/, icon: 'Drumstick' },
    '고기·구이': { match: /고기·?구이|삼겹살|목살|곱창|막창|갈비|불고기|바베큐|바비큐/, icon: 'Beef' },
    도시락: { match: /도시락|한솥/, icon: 'UtensilsCrossed' },
    '카페·디저트': { match: /카페|디저트|커피|라떼|아메리카노|버블티|케이크|도넛|와플|빙수|마카롱|아이스크림|베이커리/, icon: 'Coffee' },
    기타: {},
  },
  rent: {
    전자기기: { match: /전자기기|충전기|배터리|케이블|젠더|노트북|이어폰|태블릿|아이패드|마우스|키보드|멀티탭/ },
    학습용품: { match: /학습용품|계산기|필기구|문구류|필통|형광펜|컴퍼스/ },
    생활용품: { match: /생활용품|우산|담요|다리미|청소기|헤어드라이기/ },
    도서: { match: /도서(?!관)|전공[책서]|교재|문제집|참고서|소설책|교과서/, icon: 'BookOpen' },
    촬영장비: { match: /촬영장비|카메라|삼각대|짐벌|촬영조명|렌즈|고프로|캠코더|dslr/i, icon: 'Camera' },
    스포츠: { match: /스포츠|운동용품|축구공|농구공|배구공|농구화|축구화|배드민턴|라켓|탁구채|야구글러브|요가매트/, icon: 'Volleyball' },
    공구: { match: /공구|드라이버|드릴|망치|펜치|렌치|줄자|니퍼|글루건/, icon: 'Wrench' },
    '의류·잡화': { match: /의류|잡화|정장|넥타이|재킷|자켓|셔츠|구두|가방|캐리어|졸업가운|학사모/, icon: 'Shirt' },
    악기: { match: /악기|통기타|일렉기타|어쿠스틱기타|베이스기타|바이올린|피아노|우쿨렐레|드럼|플루트/, icon: 'Music' },
    '캠핑·야외': { match: /캠핑|야외용품|텐트|돗자리|침낭|아이스박스|랜턴|피크닉/, icon: 'Tent' },
    '게임·취미': { match: /게임|취미|닌텐도|플레이스테이션|퍼즐|콘솔/, icon: 'Gamepad2' },
    기타: {},
  },
}
const cats = { food: Object.keys(categoryCatalog.food), rent: Object.keys(categoryCatalog.rent) }
const money = (n) => Number(n || 0).toLocaleString('ko-KR') + '원'
function matchesQuery(query, fields) {
  if (!query.trim()) return true
  const haystack = fields.map(value => String(value || '').replace(/\s+/g, '')).join(' ').normalize('NFC').toLowerCase()
  return query.normalize('NFC').toLowerCase().trim().split(/\s+/).every(word => haystack.includes(word))
}
const time = (t) => new Date(t).toTimeString().slice(0, 5)
const date = (t) => {
  const d = new Date(t)
  return (
    (d.toDateString() === new Date().toDateString()
      ? '오늘'
      : d.getMonth() + 1 + '월 ' + d.getDate() + '일') +
    ' ' +
    time(t)
  )
}
const ended = (p) => ['done', 'cancel'].includes(p.stage)
// Only the viewer's open NPC room can have a pending offer. Keep the
// listing's deadline and revision intact for expiration and server checks.
const offered = p => !!(p.npc && p.stage === 'open' && p.suggestion)
const rentalHour = 3600000
function rentalCost(s, start, end) {
  const unit = s.period === '하루' ? 24 * rentalHour : s.period === '시간당' ? rentalHour : Infinity
  return (s.rate ?? s.price) * Math.max(1, Math.ceil((end - start) / unit))
}
function slotFree(s, at, end) {
  return !s.paused && s.from <= at && end <= s.at && !s.slots.some(x => x.at < end && at < x.end)
}
const currentTerms = p => offered(p) ? { ...p, ...p.suggestion } : p
// NPC hosts bring their friends. Only the host and the inquiring member have accounts in the chat.
const foodCount = p => p.npc ? (['pickup','done'].includes(p.stage) ? p.cap : p.cap - 1) : p.members.length
const priceLabel = p => p.kind === 'food' ? '1인' : p.lend ? p.period : offered(p) ? '협의가' : '대여료'
const left = (p) => Math.ceil((p.at - Date.now()) / 60000)
const remain = (p) =>
  left(p) < 1
    ? '마감'
    : left(p) < 60
      ? left(p) + '분 남음'
      : left(p) < 1440
        ? Math.floor(left(p) / 60) + '시간 남음'
        : Math.floor(left(p) / 1440) + '일 남음'
const status = (p) => p.inactive || (p.stage === 'cancel' && p.closedRooms) ? '거래 종료' :
  p.stage==='pay' && p.split && (!p.split.amounts || p.split.pending) ? '정산 협의 중' : p.lend ? stockStatus(p) : p.npcLender && p.stage==='handoff' ? '수령 확인' : (p.lost || p.expired || p.stage === 'closed' || (p.stage === 'open' && left(p) < 1)
  ? '모집 마감' : p.npc && p.stage === 'open' && p.members.length > 1 ? '협의 중' : stages[p.stage])
function statusTone(p) {
  if (p.lend || p.lost || p.expired) return
  if (p.stage === 'done') return 'success'
  if (p.stage === 'cancel') return 'danger'
  if (['pay', 'refund', 'deposit', 'returned'].includes(p.stage)) return 'pending'
  if (p.stage === 'open' && p.kind === 'food') {
    const minutes = left(p)
    if (minutes > 0 && minutes <= 30) return 'pending'
  }
}
const go = (path) => {
  if (location.hash === '#' + path) return
  location.hash = path
  // Only a navigation initiated here guarantees a previous in-app screen.
  history.replaceState({ ericaNavigation: true }, '')
}
const back = () => {
  if (history.state?.ericaNavigation) history.back()
  else location.replace('#home')
}
function I({ n, s = 22, fill = 'none' }) {
  const icon = iconPaths[n] || iconPaths.Circle
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={s}
      height={s}
      stroke="currentColor"
      fill={fill}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icon.map(([t, a], i) => React.createElement(t, { ...a, key: i }))}
    </svg>
  )
}
const Icon = ({ n, label, onClick }) => (
  <button type="button" className="icon" title={label} aria-label={label} onClick={onClick}>
    <I n={n} />
  </button>
)
function ThemeToggle() {
  const dark = React.useSyncExternalStore(ericaTheme.subscribe, ericaTheme.current) === 'dark'
  const label = dark ? '라이트 모드로 전환' : '다크 모드로 전환'
  return (
    <button type="button" className="icon theme-toggle" title={label} aria-label={label} onClick={ericaTheme.toggle}>
      <I n="Moon" />
      <I n="Sun" />
    </button>
  )
}
function Empty({ title = '아직 등록된 글이 없어요', sub, icon = 'Inbox', children }) {
  return (
    <div className="empty">
      <I n={icon} s={34} />
      <b>{title}</b>
      {sub && <small>{sub}</small>}
      {children}
    </div>
  )
}
function Btn({ children, kind = '', ...props }) {
  return (
    <button type="button" className={'btn ' + kind} {...props}>
      {children}
    </button>
  )
}
function Field({ label, source, ...props }) {
  const [issue, warn] = use('')
  const id = React.useId()
  const field = ref()
  effect(() => {
    if (issue && field.current?.validity.valid) warn('')
  }, [props.value, issue])
  function validate(e) {
    const x = e.target, valid = x.validity
    const parent = x.closest('details')
    if (parent && !valid.valid) parent.open = true
    warn(valid.valid ? '' : valid.valueMissing ? '필수 항목을 입력해 주세요.' :
      valid.rangeUnderflow ? x.min + ' 이상 입력해 주세요.' :
      valid.rangeOverflow ? x.max + ' 이하로 입력해 주세요.' :
      valid.stepMismatch ? '정수로 입력해 주세요.' : x.title || '입력 형식을 확인해 주세요.')
  }
  return (
    <label>
      {label}{source && <span className="input-source" aria-hidden="true">{source}</span>}
      <input ref={field} required aria-label={label} aria-invalid={issue ? true : undefined}
        aria-describedby={issue ? id : undefined} onInvalid={validate}
        onBlur={e => { if (e.target.value || issue) validate(e) }}
        onInput={e => { if (issue) validate(e) }} {...props} />
      {issue && <small id={id} role="alert" className="trade-warning">{issue}</small>}
    </label>
  )
}
function Dropdown({ label, options, value, onChange, compact = false }) {
  const id = React.useId()
  const trigger = ref(), menu = ref()
  const [active, highlight] = use(null)
  const open = active !== null
  const selected = Math.max(0, options.findIndex(([key]) => key === value))
  const close = () => highlight(null)
  function choose(index) {
    onChange(options[index][0])
    close()
    trigger.current.focus({ preventScroll: true })
  }

  // Keep the popup inside the visible viewport, including in the review dialog.
  React.useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current, list = menu.current
    const viewport = window.visualViewport
    function position() {
      const box = button.getBoundingClientRect()
      const top = viewport?.offsetTop || 0
      const bottom = top + (viewport?.height || innerHeight)
      if (box.bottom < top || box.top > bottom) return close()
      const above = box.top - top - 16, below = bottom - box.bottom - 16
      const up = below < Math.min(list.scrollHeight + 2, 292) && above > below
      const width = Math.max(box.width, compact ? 164 : 0)
      list.style.width = width + 'px'
      list.style.left = (compact ? box.right - width : box.left) + 'px'
      list.style.maxHeight = Math.min(292, up ? above : below) + 'px'
      list.style.top = (up ? box.top - 6 - list.offsetHeight : box.bottom + 6) + 'px'
    }
    function outside(e) {
      if (!button.contains(e.target) && !list.contains(e.target)) close()
    }
    position()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    window.addEventListener('scroll', position, true)
    window.addEventListener('resize', position)
    viewport?.addEventListener('resize', position)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      viewport?.removeEventListener('resize', position)
    }
  }, [open, compact])
  React.useLayoutEffect(() => {
    if (open) menu.current.children[active].scrollIntoView({ block: 'nearest' })
  }, [active])

  function keyDown(e) {
    const last = options.length - 1
    if (e.key === 'Tab') return close()
    if (e.key === 'Escape' && open) close()
    else if (e.key === 'Enter' || e.key === ' ') open ? choose(active) : highlight(selected)
    else if (e.key === 'Home') highlight(0)
    else if (e.key === 'End') highlight(last)
    else if (e.key === 'ArrowDown') highlight(open ? Math.min(active + 1, last) : selected)
    else if (e.key === 'ArrowUp') highlight(open ? Math.max(active - 1, 0) : selected)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <div className={'dropdown' + (compact ? ' compact' : '')}>
      {!compact && <label htmlFor={id}>{label}</label>}
      <button
        type="button" id={id} ref={trigger} role="combobox" className="dropdown-trigger"
        aria-label={label} aria-expanded={open} aria-haspopup="listbox"
        aria-controls={open ? id + '-list' : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        onKeyDown={keyDown}
        onClick={() => {
          trigger.current.focus({ preventScroll: true })
          open ? close() : highlight(selected)
        }}
      >
        {compact && <I n="ArrowUpDown" s={15} />}
        {options[selected][1]}
        <I n="ChevronDown" s={compact ? 16 : 19} />
      </button>
      {open && (
        <div className="dropdown-menu" id={id + '-list'} role="listbox" aria-label={label}
          ref={menu} onMouseDown={(e) => e.preventDefault()}>
          {options.map(([key, text], i) => (
            <div key={key} role="option" id={id + '-' + i} aria-selected={i === selected}
              className={i === active ? 'highlighted' : ''} onClick={() => choose(i)}>
              {text}
              {i === selected && <I n="Check" s={18} />}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
function Section({ title, link, controls, children }) {
  return (
    <section>
      <div className="heading">
        <h2>{title}</h2>
        {controls}
        {link && (
          <button className="muted flex" onClick={() => go(link)}>
            전체보기
            <I n="ChevronRight" s={15} />
          </button>
        )}
      </div>
      {children}
    </section>
  )
}
async function request(body) {
  if (window.ericaWeb) return window.ericaWeb.request(body)
  const r = await fetch(
    '/api',
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  )
  const data = await r.json()
  if (!r.ok) throw Object.assign(Error(data.error), { status: r.status })
  return data
}
// The splash starts before Babel loads. Wait only for its remaining animation,
// in parallel with the initial request, then move the mark to its real position.
function useLaunch() {
  const [played, finish] = use(() => {
    try {
      const seen = sessionStorage.getItem('erica.launched')
      sessionStorage.setItem('erica.launched', '1')
      return Boolean(seen)
    } catch { return false }
  })
  effect(() => {
    if (played) return
    const name = document.querySelector('.launch-name')
    const animations = name?.getAnimations?.() || []
    Promise.allSettled(animations.map((a) => a.finished)).then(() => finish(true))
  }, [])
  React.useLayoutEffect(() => {
    const splash = document.getElementById('launch')
    if (!played || !splash) return
    const from = splash.querySelector('img').getBoundingClientRect()
    splash.remove()
    const logo = document.querySelector('.login-body .brand img')
    if (!logo || !logo.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = logo.getBoundingClientRect()
    const x = from.left - to.left + (from.width - to.width) / 2
    const y = from.top - to.top + (from.height - to.height) / 2
    logo.animate([
      { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})` },
      { transform: 'none' },
    ], { duration: 260, easing: 'cubic-bezier(.65,0,.2,1)' })
  }, [played])
  return played
}
function badgeEnabled(u) {
  try {
    return localStorage.getItem('erica.badge.' + u) !== 'off'
  } catch {
    return true
  }
}
function ListSkeleton() {
  return <main className="skeleton narrow" role="status" aria-label="화면을 불러오고 있어요">
    <i /><i />
    {[1,2,3].map(i => <div key={i}><i/><span><i/><i/></span></div>)}
  </main>
}

// The entry script only defines the login and shared navigation. Fetch each
// signed-in screen's dependencies once, in parallel with its live data.
const viewFiles = {
  inventory: ['lending'],
  new: ['editor', 'trade', 'banks', 'ai', 'lending'],
  edit: ['editor', 'trade', 'banks', 'ai', 'lending'],
  chat: ['chat', 'app', 'trade', 'banks', 'ai'],
  detail: ['app', 'trade', 'banks', 'ai', 'lending'],
  chats: ['chat'],
  banks: ['banks'],
  activity: ['account', 'chat'],
  alerts: ['account', 'chat'],
  settings: ['account', 'banks'],
  profile: ['account', 'banks'],
  reviews: ['account', 'banks'],
  listings: ['account', 'banks'],
  account: ['account'],
  blocked: ['account'],
  reports: ['account'],
  admin: ['account'],
}
function useViewFiles(page) {
  const [failed, fail] = use(false)
  const [, refresh] = use(0)
  const names = page && typeof loadViews !== 'undefined'
    ? [...loadViews.shared, ...(Object.hasOwn(viewFiles, page) ? viewFiles[page] : [])] : []
  const ready = names.every(name => loadViews.ready.has(name))
  React.useLayoutEffect(() => {
    if (ready || failed) return
    let active = true
    Promise.all(names.map(loadViews.load)).then(
      () => { if (active) refresh(n => n + 1) },
      () => { if (active) fail(true) },
    )
    return () => { active = false }
  }, [page, ready, failed])
  return { ready, failed, retry: () => fail(false) }
}
function useTabMotion(route, ready, enabled) {
  const content = ref(null), previous = ref(-1)
  React.useLayoutEffect(() => {
    // Keep the last visible tab while the next tab's data and JSX load.
    if (!ready) return
    const from = previous.current
    const to = enabled ? nav.findIndex(([key]) => key === route) : -1
    previous.current = to
    if (from < 0 || to < 0 || from === to || !content.current?.animate ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const motion = content.current.animate([
      { transform: to > from ? 'translateX(12px)' : 'translateX(-12px)', opacity: 0.65 },
      { transform: 'none', opacity: 1 },
    ], { duration: 180, easing: 'cubic-bezier(.22,.72,.22,1)' })
    return () => motion.cancel()
  }, [route, ready, enabled])
  return content
}
function WithdrawalGate({ uid, cancel, submitting, children }) {
  const [sent, save] = use(null), [code, setCode] = use(''),
    [busy, wait] = use(''), [error, warn] = use(''),
    [session, setSession] = use(null), [now, tick] = use(Date.now)
  const input = ref()
  const until = sent ? 0 : session?.verifiedUntil || 0
  effect(() => {
    request({action:'withdrawStatus',uid}).then(setSession, () => warn('계정 정보를 확인하지 못했어요. 새로고침해 주세요.'))
  }, [uid])
  const seconds = sent ? Math.max(0, Math.ceil((sent.deadline - now) / 1000)) : 0
  const cooldown = Math.max(0, seconds - 150)
  effect(() => {
    if (!seconds && until <= now) return
    const timer = setTimeout(() => tick(Date.now()), 1000)
    return () => clearTimeout(timer)
  }, [sent, until, now])
  effect(() => { if (sent) input.current?.focus() }, [sent])
  if (!session) return error ? <p role="alert">{error}</p> : <p role="status">계정 확인 중…</p>
  if (session.guest || until > now || submitting) return children

  async function authenticate(send) {
    if (busy || (send ? cooldown : !seconds || code.length !== 6)) return
    wait(send ? 'send' : 'verify')
    warn('')
    try {
      if (send) {
        const result = await request({action:'withdrawCode',uid})
        save({id:result.id, deadline:Date.now() + result.remaining, hint:result.hint})
      } else {
        const result = await request({action:'withdrawVerify',uid,id:sent.id,code})
        save(null)
        setSession(result)
      }
      setCode('')
    } catch (e) {
      warn(e.status ? e.message : '연결을 확인하고 다시 시도해 주세요.')
      setCode('')
    } finally {
      tick(Date.now())
      wait('')
    }
  }
  return <form className="stack withdraw-verify" onSubmit={e => {
    e.preventDefault()
    authenticate(!sent || !seconds)
  }}>
    <h2>이메일로 본인 확인</h2>
    <p><b>{session.email}</b><br/>{seconds ? '이 주소로 보낸 인증 코드 6자리를 입력해 주세요.'
      : sent ? '코드가 만료됐어요. 새 코드를 받아 주세요.' : '이 주소로 인증 코드를 보내 드려요.'}</p>
    {seconds > 0 && <label>인증 코드 <span className="accent">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,'0')}</span>
      <input ref={input} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        placeholder="숫자 6자리" value={code} readOnly={!!busy}
        onChange={e => setCode(e.target.value.replace(/\D/g,''))}/>
      {window.ericaWeb.development && sent.hint && <small>테스트 코드 {sent.hint}</small>}
    </label>}
    {error && <small role="alert">{error}</small>}
    <small>인증 후 마지막으로 확인해야 계정이 삭제돼요.</small>
    <div className="flex">
      {cancel && <Btn kind="sub" onClick={cancel}>취소</Btn>}
      <Btn type="submit" disabled={!!busy || (seconds > 0 && code.length !== 6)} aria-busy={!!busy}>
        {busy === 'send' ? '보내는 중…' : busy ? '확인 중…' : seconds ? '인증하기' : sent ? '코드 다시 받기' : '인증 코드 받기'}
      </Btn>
    </div>
    {seconds > 0 && <Btn kind="sub" onClick={() => authenticate(true)} disabled={!!busy || cooldown > 0}>
      코드 다시 받기{cooldown > 0 && ' (' + cooldown + '초)'}
    </Btn>}
  </form>
}

function App() {
  const [d, set] = use(null),
    [route, setRoute] = use(location.hash.slice(1) || 'home'),
    [offline, off] = use(false),
    [toast, msg] = use(''),
    [sheet, show] = use(null),
    [editorVersion, setEditorVersion] = use(0)
  const [page, pid, room] = route.split('/'),
    timer = ref(),
    busy = ref(false),
    reading = ref(false),
    queued = ref(false),
    seq = ref(0)
  const session = React.useMemo(() => ({
    screens: new Map(), positions: new Map(), recent: [], viewed: [],
  }), [d?.u])
  const say = (t) => {
    msg(t)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => msg(''), 3200)
  }
  async function refresh() {
    if (busy.current || reading.current) {
      queued.current = true
      return
    }
    reading.current = true
    const i = ++seq.current
    try {
      const data = await request()
      if (i === seq.current) {
        set(data)
        off(false)
      }
    } catch (error) {
      if (i === seq.current) off(error.status ? error.message : '서버에 연결할 수 없어요')
    } finally {
      reading.current = false
      if (queued.current && !busy.current) {
        queued.current = false
        refresh()
      }
    }
  }
  effect(() => {
    function change() {
      show(null)
      setRoute(location.hash.slice(1) || 'home')
      if (window.ericaWeb) refresh()
    }
    history.scrollRestoration = 'manual'
    addEventListener('hashchange', change)
    addEventListener('firebase-data', refresh)
    refresh()
    const t = setInterval(() => {
      if (!document.hidden) refresh()
    }, window.ericaWeb ? 60000 : 4000)
    function resume() {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', resume)
    addEventListener('online', resume)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', resume)
      removeEventListener('online', resume)
      removeEventListener('hashchange', change)
      removeEventListener('firebase-data', refresh)
    }
  }, [])
  async function act(action, b = {}, message) {
    if (busy.current) return
    busy.current = true
    seq.current++
    try {
      const next = await request({ action, ...b })
      if (action !== 'code') {
        set(next)
        show(null)
        msg('')
      }
      off(false)
      if (message) say(message)
      return next
    } catch (e) {
      say(e.status ? e.message : '연결을 확인하고 다시 시도해 주세요.')
      if (e.status === 401) go('login')
      if (e.status === 409) {
        if (b.pid?.startsWith('npc')) show(null)
        setTimeout(refresh, 0)
      }
    } finally {
      busy.current = false
      if (queued.current && !reading.current) {
        queued.current = false
        refresh()
      }
    }
  }
  const launched = useLaunch()
  const view = useViewFiles(!d || (!d.demo && !d.me) ? null : page)
  const visible = view.ready && d && (!d.viewRoute || d.viewRoute === route)
  const canTrade = d?.me?.verified || d?.me?.guest
  const tabContent = useTabMotion(route, launched && !!visible, !!(d?.demo || canTrade))
  React.useLayoutEffect(() => {
    if (!launched || !visible) return
    const remember = () => session.positions.set(route, window.scrollY)
    if (page !== 'chat') scrollTo(0, session.positions.get(route) || 0)
    addEventListener('scroll', remember, { passive: true })
    return () => removeEventListener('scroll', remember)
  }, [route, session, launched, !!visible])
  if (!launched) return null
  if (view.failed) return <div className="loading">
    화면을 불러오지 못했어요.<Btn onClick={view.retry}>다시 시도</Btn>
  </div>
  // Keep the same indicator mounted while a tab loads its data or JSX.
  const keepTabs = (d?.demo || canTrade) && nav.some(([key]) => key === route) &&
    (typeof loadViews === 'undefined' || loadViews.shared.every(name => loadViews.ready.has(name)))
  if (!visible && !keepTabs && !offline) return <ListSkeleton />
  if (!visible && offline)
    return (
      <div className="loading">
        <img src="./mark.svg?v=fast1" width="52" height="52" alt="에리카쉐어" />
        <b role="alert">{offline}</b>
        <Btn onClick={refresh}>다시 시도</Btn>
      </div>
    )
  const chats = d.chats || []
  const unreadChats = chats.reduce((total, c) => total + c.unread, 0)
  const p = d.posts.find((x) => x.id === pid),
    accountPage = ['profile', 'reviews', 'listings', 'inventory', 'settings', 'account', 'banks', 'blocked', 'reports', 'admin'].includes(page),
    activeTab = nav.findIndex(([key]) => key === (accountPage ? 'activity' : page)),
    main = activeTab >= 0 && !accountPage && !(page === 'chats' && pid),
    unread = d.alerts.some((a) => a.at > d.me?.seen) && badgeEnabled(d.u)
  const composer = page === 'chat' && canTrade && p?.npc && !p.lend && p.stage === 'open' && left(p) > 0 &&
    (room || '') === (p.kind === 'food' ? '' : d.u)
  const chat = chats.find(c => c.pid === pid && c.room === (room || '')) ||
    (composer && { id:pid + ':' + (room || ''), pid, room:room || '', seen:0, unread:0, closed:false })
  const guard = (fn) => canTrade ? fn() : go('login')
  const run = (action, b = {}, m) => act(action, { pid, revision: p?.revision, ...b }, m)
  const create = () => guard(() => page === 'food' ? go('new/food') : show(page === 'rent' ? 'createRent' : 'create'))
  const title =
    (page === 'profile' && pid && pid !== d.u ? '프로필'
      : page === 'chat' && chat ? chatTitle(chat, p, d)
      : page === 'chats' && pid ? '거래별 채팅' : titles[page]) ||
    (page === 'new' || page === 'edit'
      ? page === 'edit'
        ? '공고 수정'
        : pid === 'food'
          ? '반띵 파티 만들기'
          : pid === 'lend' ? '물건 빌려주기' : '물건 구하기'
      : p?.kind === 'food'
        ? '반띵 파티'
        : p?.lend ? '빌려드려요' : p?.npcLender || p?.stockId ? '대여 거래' : '대여 요청')
  const screens = {
    home: () => <Home />,
    food: () => <Browse />,
    rent: () => <Browse />,
    search: () => <Browse />,
    likes: () => <Browse />,
    activity: () => <Activity />,
    detail: () => p?.lend ? <StockDetail /> : p ? <Detail /> : pid?.startsWith('npc') && <Empty title="이미 마감된 모집글이에요" />,
    inventory: () => <Inventory />,
    chats: () => <Inbox />,
    chat: () => chat ? <Chat chat={chat} /> : <Empty title="참여할 수 없는 채팅이에요" icon="Lock" />,
    new: () => pid === 'lend' ? <LendEditor key={editorVersion} /> : <Editor key={editorVersion} />,
    edit: () => p?.lend ? <LendEditor key={editorVersion} /> : p && <Editor key={editorVersion} />,
    login: () => <Login />,
    profile: () => <Profile />,
    reviews: () => <Profile />,
    listings: () => <Profile />,
    settings: () => <Settings />,
    account: () => <AccountInfo />,
    banks: () => <BankAccounts />,
    blocked: () => <Blocked />,
    alerts: () => <Alerts />,
    reports: () => <Reports />,
    admin: () => <Reports />,
  }
  const need =
    (!d.demo && !d.me) ||
    ((accountPage || ['new', 'edit', 'alerts', 'chat', 'chats', 'activity', 'likes'].includes(page)) &&
      !d.me)
  if (d.deletionPending) return <main className="loading">
    <b>계정 삭제를 마쳐 주세요</b>
    <p>프로필과 글은 삭제됐어요. 남은 계정 삭제를 마쳐 주세요.</p>
    {toast && <p role="alert">{toast}</p>}
    <WithdrawalGate key={d.pendingUid} uid={d.pendingUid}>
      <Btn onClick={async()=>{
        const result = await act('deleteAccount',{uid:d.pendingUid,confirm:'삭제'})
        if (result && !result.deletionPending) say('계정을 삭제했어요.')
      }}>계정 삭제 마치기</Btn>
    </WithdrawalGate>
    <Btn kind="sub" onClick={()=>act('logout')}>로그아웃</Btn>
  </main>
  if (need && window.ericaWeb)
    return (
      <ctx.Provider value={{ ...d, act, say, loginNotice: toast, clearNotice: () => msg('') }}>
        <main className="access">
          <aside className="welcome">
            <strong>배달비는 나누고,<br />필요한 물건은 빌리고.</strong>
            <p>한양대 ERICA 학생들의 캠퍼스 공유 공간</p>
          </aside>
          <Login />
        </main>
      </ctx.Provider>
    )
  return (
    <ctx.Provider value={{ ...d, session, route, chats, p, page, pid, room, guard, run, act, say, show, toast }}>
      <header>
        <div className="bar" data-page={page}>
          {page === 'home' ? (
            <button className="brand" onClick={() => scrollTo(0, 0)}>
              <img src="./mark.svg?v=fast1" alt="" />
              에리카쉐어
            </button>
          ) : (
            <div className={'flex' + (page === 'chat' ? ' chat-heading' : '')}>
              {!main && <Icon n="ChevronLeft" label="뒤로" onClick={back} />}
              <h1>{title}</h1>
            </div>
          )}
          <nav
            aria-label="주요 메뉴"
            className={activeTab < 0 ? 'secondary' : ''}
            style={{ '--tabs': nav.length, '--index': activeTab }}
          >
            {activeTab >= 0 && (
              <span className="tab-indicator" aria-hidden="true">
                <span key={activeTab} />
              </span>
            )}
            {nav.map(([key, n, label], index) => (
              <button
                key={key}
                className={index === activeTab ? 'active' : ''}
                aria-label={label}
                aria-description={key === 'chats' && unreadChats && badgeEnabled(d.u)
                  ? '읽지 않은 메시지 ' + unreadChats + '개' : undefined}
                aria-current={index === activeTab ? 'page' : undefined}
                onClick={() => (route === key ? scrollTo(0, 0) : go(key))}
              >
                <I n={n} s={23} />
                {label}
                {key === 'chats' && unreadChats > 0 && badgeEnabled(d.u) && (
                  <ChatBadge count={unreadChats} />
                )}
              </button>
            ))}
          </nav>
          <div className="flex">
            {visible && canTrade && ((page === 'new' && ['food','rent','lend'].includes(pid)) ||
              (page === 'edit' && p?.host === d.u && !p.deleted && !(p.lend && p.slots.length))) &&
              <DraftResetButton busy={busy} restart={() => setEditorVersion(n => n+1)} />}
            {page === 'chat' && chat && <ClearChatButton chat={chat} />}
            {main && (
              <>
                {page === 'home' && <form className="home-search" role="search" onSubmit={e => {
                  e.preventDefault()
                  const query = e.currentTarget.elements.term.value.trim()
                  for (const key of ['kind', 'category', 'open', 'rowCount', 'sort'])
                    session.screens.delete('search/' + key)
                  session.screens.set('search/query', query)
                  session.positions.delete('search')
                  if (query) rememberRecent(session.recent, query)
                  go('search')
                }}>
                  <input name="term" type="search" placeholder="음식, 물건, 장소 검색" aria-label="통합 검색" />
                  <button aria-label="검색하기"><I n="Search" s={20} /></button>
                </form>}
                {page === 'food' || page === 'rent'
                  ? visible && <BrowseSearchShortcut key={page} content={tabContent} />
                  : page !== 'chats' && page !== 'activity' && <Icon n="Search" label="검색" onClick={() => go('search')} />}
                {page !== 'activity' && (
                  <span className={unread ? 'dot' : ''}>
                    <Icon n="Bell" label="알림" onClick={() => go('alerts')} />
                  </span>
                )}
              </>
            )}
            {page === 'activity' && (
              <Icon n="Settings" label="설정" onClick={() => go('settings')} />
            )}
            {!need && page === 'settings' && <ThemeToggle />}
            {!need && page === 'profile' && (!pid || pid === d.u) && (
              <button className="edit-profile accent" onClick={() => show({ action: 'name', title: '프로필 편집' })}>
                편집
              </button>
            )}
            {page === 'detail' && p && (
              <>
                <Like x={p} />
                <Icon
                  n="Share2"
                  label="공유"
                  onClick={async () => {
                    try {
                      if (navigator.share) await navigator.share({ title: p.title, url: location.href })
                      else {
                        await navigator.clipboard.writeText(location.href)
                        say('링크를 복사했어요.')
                      }
                    } catch (e) {
                      if (e.name !== 'AbortError') say('링크를 복사할 수 없어요.')
                    }
                  }}
                />
              </>
            )}
          </div>
        </div>
      </header>
      {window.ericaWeb?.development && <div className="warning" role="status">
        로컬 테스트 · {document.querySelector('meta[name="local-ai"]')?.content === 'live'
          ? '요청 내용은 외부 서비스에 전달돼요.' : '예시 응답을 사용해요.'}
      </div>}
      {d.postsDenied && (
        <div className="warning" role="alert">
          로그인은 완료됐지만 게시글을 읽을 권한이 없어요. 운영자에게 문의해 주세요.
        </div>
      )}
      {offline && (
        <button className="warning" onClick={refresh}>
          연결이 끊겼어요. 다시 시도
        </button>
      )}
      {!visible ? <ListSkeleton /> : <main data-page={page} ref={tabContent} key={route + (d.u || '')}>
        {need ? (
          <Login />
        ) : (
          Object.hasOwn(screens, page) && screens[page]() || <Empty title="글을 찾을 수 없어요" />
        )}
      </main>}
      {canTrade && !d.postsDenied && ['home', 'food', 'rent'].includes(page) && (
        <button className="fab" type="button" aria-label="글쓰기" onClick={create}>
          <I n="Plus" s={27} />
          <span>글쓰기</span>
        </button>
      )}
      {sheet && <Sheet type={sheet} />}
      {toast && !sheet && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </ctx.Provider>
  )
}
function Like({ x }) {
  const { me, guard, act } = useApp(),
    liked = me?.likes.includes(x.id)
  return (
    <button
      className={'icon like ' + (liked ? 'liked' : '')}
      aria-label={liked ? '찜 취소' : '찜하기'}
      aria-pressed={!!liked}
      onClick={() =>
        guard(() =>
          act('like', { pid: x.id }, liked ? '찜을 해제했어요.' : '내 활동의 찜한 글에 저장했어요.'),
        )
      }
    >
      <I n="Heart" s={21} fill={liked ? 'currentColor' : 'none'} />
    </button>
  )
}
