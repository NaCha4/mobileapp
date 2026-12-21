// The server authenticates each request. Only send user-selected inputs, never a profile or a post.
const aiReady = () => Boolean(window.ericaWeb?.aiAvailable)
const aiMask = (s) => s
  .replace(/[\w.+-]+@[\w.-]+\.\w+|(?:\d[- .]?){9,}\d/g, '[가림]')
  .replace(/(?:은행|계좌|연락처|전화번호)[^\n]*/g, '[가림]')
const aiError = (e) => e.status === 429 ? '요청이 많아요. 잠시 후 다시 시도해 주세요.'
  : e.status === 422 ? '반띵·대여 거래에 필요한 내용만 처리할 수 있어요. 입력을 확인해 주세요.'
  : e.status === 400 ? '요청을 확인할 수 없어요. 새로고침 후 다시 시도해 주세요.'
  : e.status === 403 ? '학교 인증 또는 거래방 참여 권한을 확인해 주세요.'
  : e.status === 401 ? '로그인과 학교 인증을 확인해 주세요.'
  : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'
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

function AiWriter({ kind, apply, disabled, onBusy }) {
  const [open, toggle] = use(false), [text, write] = use(''), [note, inform] = use('')
  const { ask, pending, error } = useAi()
  const food = kind === 'food'
  return <div className="ai-card writer">
    <AiButton aria-expanded={open} disabled={pending} aria-label="한 줄로 초안 작성" onClick={() => toggle(!open)}>
      <span>한 줄로 초안 작성<small>{food ? '메뉴와 가격, 인원을 한 문장으로' : '물품과 시간, 대여료를 한 문장으로'}</small></span>
      <I n={open ? 'ChevronUp' : 'ChevronDown'} s={18}/>
    </AiButton>
    {open && <div className="ai-body">
      <textarea autoFocus rows={3} maxLength={600} value={text} aria-label="초안 요청" disabled={pending}
        onChange={(e) => { write(e.target.value); inform('') }}
        placeholder={food ? '피자 한 판 2명이서 나눠요. 30분 뒤 마감, 학생회관 앞, 총 18,000원'
          : '내일 오후 2시부터 5시까지 제1공학관에서 공학용 계산기를 3천 원에 빌리고 싶어요.'} />
      <Btn disabled={disabled || pending || !text.trim()} onClick={() => {
        onBusy(true)
        inform('')
        ask({ task: 'draft', kind, text: aiMask(text) }, (data) => {
          if (!cats[kind].includes(data.category)) delete data.category
          const keys = ['title','items','category','body','at','place',
            ...(food ? ['cap','subtotal','delivery','discount','total'] : ['price','deposit','end'])]
          const fields = Object.fromEntries(keys.filter(k => data[k] != null).map(k => [k, data[k]]))
          if (food) fields.sides = orderSides(data)
          if (apply(fields).length) toggle(false)
          else inform('새로 채울 수 있는 항목이 없어요. 바꿀 칸을 비운 뒤 다시 시도해 주세요.')
        }).finally(() => onBusy(false))
      }}>{pending ? '초안 작성 중…' : '입력칸에 채우기'}</Btn>
      {(error || note) && <small role="status">{error || note}</small>}
    </div>}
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
      <div className="ai-languages">
        {['한국어', 'English', '中文', '日本語'].map(language =>
          <button key={language} disabled={pending} type="button" onClick={() =>
            ask({ task: 'translate', language, pid: message.pid, room: message.room, mid: message.id }, r =>
              set(r.translation || '번역할 내용이 없어요.'))}>{language}</button>)}
      </div>
      <div role="status">{pending ? '번역 중…' : error || translated}</div>
    </div>}
  </div>
}

function AiTerms({ apply, onBusy }) {
  const { messages, p, room } = useApp()
  const { ask, pending, error } = useAi()
  const [note, inform] = use('')
  if (!messages.some(m => !m.event && m.text && m.pid === p.id && m.room === room)) return null
  function analyze() {
    inform('')
    onBusy(true)
    ask({ task: 'terms', pid: p.id, room }, (result) => {
      const keys = ['at','end','place','items','price','deposit']
      const used = apply(Object.fromEntries(keys.filter(k => result[k] != null).map(k => [k, result[k]])))
      if (!used.length) inform('새로 반영할 조건이 없어요. 직접 입력한 값은 유지했어요.')
    }).finally(() => onBusy(false))
  }
  return <div className="ai-card ai-body">
    <AiButton onClick={analyze} disabled={pending}>{pending ? '대화 정리 중…' : '채팅에서 조건 채우기'}</AiButton>
    {(error || note) && <small role="status">{error || note}</small>}
  </div>
}
