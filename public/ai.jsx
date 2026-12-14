// The server authenticates each request. Only send user-selected inputs, never a profile or a post.
const aiReady = () => Boolean(window.ericaWeb?.aiAvailable)
const aiMask = (s) => s
  .replace(/[\w.+-]+@[\w.-]+\.\w+|(?:\d[- .]?){9,}\d/g, '[가림]')
  .replace(/(?:은행|계좌|연락처|전화번호)[^\n]*/g, '[가림]')
const aiError = (e) => e.status === 429 ? '요청이 많아요. 잠시 후 다시 시도해 주세요.'
  : [401, 403].includes(e.status) ? '로그인과 학교 인증을 확인해 주세요.'
  : 'AI에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'
function useAi() {
  const [pending, setPending] = use(false), [error, setError] = use('')
  const current = ref(0)
  effect(() => () => { current.current++ }, [])
  async function ask(data, success) {
    const id = ++current.current
    setPending(true)
    setError('')
    try {
      const result = await window.ericaWeb.askAi(data)
      if (id === current.current) success(result)
    } catch (e) {
      if (id === current.current) setError(aiError(e))
    } finally {
      if (id === current.current) setPending(false)
    }
  }
  return { pending, error, ask }
}

async function aiImage(file) {
  if (!['image/jpeg','image/webp','image/png'].includes(file.type) || file.size > 8000000)
    throw Error('image')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1850 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, bitmap.width * scale)
    canvas.height = Math.max(1, bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    // Re-encoding strips embedded metadata.
    const url = canvas.toDataURL('image/jpeg', .88)
    return url.length <= 3000000 ? url : canvas.toDataURL('image/jpeg', .65)
  } finally { bitmap.close() }
}

function AiButton({ children, icon = 'Sparkles', ...props }) {
  return <button type="button" className="ai-button" {...props}><I n={icon} s={18} />{children}</button>
}

function AiWriter({ kind, apply, disabled }) {
  const [open, toggle] = use(false), [text, write] = use(''), [note, inform] = use('')
  const { ask, pending, error } = useAi()
  const food = kind === 'food'
  return <div className="ai-card">
    <AiButton aria-expanded={open} onClick={() => toggle(!open)}>AI로 초안 작성</AiButton>
    {open && <div className="ai-body">
      <textarea rows={3} maxLength={600} value={text} aria-label="초안 요청" disabled={pending}
        onChange={(e) => { write(e.target.value); inform('') }}
        placeholder={food ? '피자 한 판 2명이서 나눠요. 30분 뒤 마감, 학생회관 앞, 총 18,000원'
          : '내일 오후 2시부터 5시까지 제1공학관에서 공학용 계산기를 3천 원에 빌리고 싶어요.'} />
      <small>요청 문장을 OpenAI에 보내요. 계좌나 연락처는 적지 마세요.</small>
      <Btn disabled={disabled || pending || !text.trim()} onClick={() =>
        ask({ task: 'draft', kind, text: aiMask(text) }, (data) => {
          if (!cats[kind].includes(data.category)) delete data.category
          const keys = ['title','items','category','body','at','place',
            ...(food ? ['cap','subtotal','delivery','discount','total'] : ['price','deposit','end'])]
          const fields = Object.fromEntries(keys.filter(k => data[k] != null).map(k => [k, data[k]]))
          const n = apply(fields)
          inform(n ? n + '개 항목을 채웠어요. 날짜와 금액을 확인해 주세요.' : '새로 채울 수 있는 항목이 없어요.')
        })}>{pending ? '초안 작성 중…' : '입력칸에 채우기'}</Btn>
      {(error || note) && <small role="status">{error || note}</small>}
    </div>}
  </div>
}

const aiNormalize = (s) => String(s || '').toLowerCase().replace(/[^가-힣a-z0-9]/g, '')
function AiFinder({ close, initial }) {
  const { posts, me, u } = useApp()
  const [query, input] = use(initial), [criteria, set] = use(null), [reading, wait] = use(false)
  const [issue, warn] = use('')
  const { ask, pending, error } = useAi()
  const file = ref()
  const busy = pending || reading
  const search = () => {
    if (busy || !query.trim()) return
    warn('')
    set(null)
    ask({ task: 'search', text: aiMask(query) }, set)
  }
  async function identify(e) {
    const photo = e.target.files[0]
    e.target.value = ''
    if (!photo) return
    wait(true)
    set(null)
    warn('')
    input('')
    try {
      const image = await aiImage(photo)
      await ask({ task: 'photo', image }, (result) => {
        if (!result.keywords?.length) return warn('물품을 구분하지 못했어요. 가까이에서 다시 찍어 주세요.')
        set({ kind: 'rent', summary: result.summary, keywords: result.keywords, photo: true })
      })
    } catch { warn('8MB 이하 JPG, PNG, WebP 사진을 선택해 주세요.') }
    finally { wait(false) }
  }
  const words = (criteria?.keywords || []).map(aiNormalize).filter(Boolean)
  const matches = !criteria ? [] : posts.filter(p => {
    if (p.deleted || p.stage !== 'open' || left(p) <= 0 || me.blocked.includes(p.host)) return false
    if (criteria.photo && p.host === u) return false
    if (criteria.kind && criteria.kind !== 'all' && criteria.kind !== p.kind) return false
    if (criteria.maxPrice != null && p.price > criteria.maxPrice) return false
    if (criteria.place && !aiNormalize(p.place).includes(aiNormalize(criteria.place))) return false
    const haystack = aiNormalize([p.title, p.items, p.category, p.body].join(' '))
    return !words.length || words.some(w => haystack.includes(w))
  }).sort((a,b) => a.at - b.at)
  return <div className="stack narrow">
    <div className="heading"><h2>AI로 찾기</h2><button className="accent" onClick={close}>일반 검색</button></div>
    <div className="ai-card ai-body">
      <textarea rows={2} aria-label="AI 검색어" maxLength={500} disabled={busy} value={query}
        onChange={e => { input(e.target.value); set(null); warn('') }}
        placeholder="학생회관 앞에서 만 원 이하로 먹을 수 있는 음식 찾아줘" />
      <div className="ai-actions">
        <AiButton disabled={busy || !query.trim()} onClick={search}>조건 검색</AiButton>
        <AiButton icon="Camera" disabled={busy} onClick={() => file.current.click()}>물품 사진 매칭</AiButton>
        <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" onChange={identify} />
      </div>
      <small>검색어나 선택한 사진을 OpenAI에 보내요. 사진은 물건만 나오게 잘라 주세요.</small>
      {(issue || error || busy) && <small role="status">{busy ? '조건을 확인하고 있어요…' : issue || error}</small>}
    </div>
    {criteria && <>
      <div className="ai-result" role="status">
        <b>{criteria.summary || criteria.keywords?.join(' · ') || '모집 중인 글'}</b>
        <small>{criteria.photo ? '이 물건을 구하는 글' : '조건에 맞는 글'} {matches.length}건</small>
      </div>
      {matches.map(x => <Row key={x.id} x={x} />)}
      {!matches.length && <Empty icon="Search" title="지금은 맞는 글이 없어요" sub="다른 조건으로 검색해 보세요." />}
    </>}
  </div>
}

function AiTranslation({ message }) {
  const [open, toggle] = use(false), [translated, set] = use('')
  const { ask, pending, error } = useAi()
  return <div className="ai-translation">
    <button type="button" aria-expanded={open} onClick={() => toggle(!open)}>
      <I n="Languages" s={14}/> 번역
    </button>
    {open && <div className="ai-body">
      <small>이 메시지만 OpenAI로 번역해요.</small>
      <div className="ai-languages">
        {['한국어', 'English', '中文', '日本語'].map(language =>
          <button key={language} disabled={pending} type="button" onClick={() =>
            ask({ task: 'translate', language, text: aiMask(message) }, r =>
              set(r.translation || '번역할 내용이 없어요.'))}>{language}</button>)}
      </div>
      <div role="status">{pending ? '번역 중…' : error || translated}</div>
    </div>}
  </div>
}

function AiTerms({ apply }) {
  const { messages, p, room, u } = useApp()
  const { ask, pending, error } = useAi()
  const [note, inform] = use('')
  const lines = messages.filter(m => !m.event && m.text && m.pid === p.id && m.room === room).slice(-12)
  if (!lines.length) return null
  function analyze() {
    const text = lines.map(m => local(m.at) + (m.from === u ? ' A ' : ' B ') + aiMask(m.text).slice(0, 300)).join('\n')
    ask({ task: 'terms', text }, (result) => {
      const used = apply(result)
      inform(used.length ? '반영한 조건 · ' + used.join(', ') + '. 나머지 항목은 그대로예요.' : '대화에서 확정된 조건을 찾지 못했어요.')
    })
  }
  return <div className="ai-card ai-body">
    <AiButton onClick={analyze} disabled={pending}>{pending ? '대화 정리 중…' : '채팅에서 조건 채우기'}</AiButton>
    <small>상대방과 동의한 경우에만 사용하세요. 이 방의 최근 대화 최대 12개를 OpenAI에 보내요. 제안 전 확인해 주세요.</small>
    {(error || note) && <small role="status">{error || note}</small>}
  </div>
}
