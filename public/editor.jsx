const deadlineSteps = [10, 20, 30, 60]
function FoodDeadline({ value, onChange, source }) {
  const { show } = useApp()
  const at = Date.parse(value)
  const now = Date.now()
  const valid = at > now + 1000
  return (
    <div className="deadline" role="group" aria-label="모집 마감">
      <b>언제까지 모집할까요?{source && <span className="input-source">{source}</span>}</b>
      <div className="deadline-options">
        {deadlineSteps.map((minutes) => (
          <button key={minutes} type="button"
            aria-pressed={value === local(now + minutes * 60000)}
            onClick={() => onChange(local(Date.now() + minutes * 60000))}>
            {minutes === 60 ? '1시간' : minutes + '분'} 후
          </button>
        ))}
      </div>
      <button type="button" className="deadline-open flex" aria-haspopup="dialog"
        onClick={() => show({ action: 'deadline', value: at, onChange })}>
        <I n="Clock3" s={20} />
        <span aria-live="polite">{valid ? deadlineText(at) : '마감 시간을 다시 선택해 주세요'}</span>
        <I n="ChevronRight" s={18} />
      </button>
      <small>인원이 모두 모이면 일찍 마감돼요.</small>
    </div>
  )
}
function TimeWheel({ label, options, value, format, onChange }) {
  const wheel = ref()
  const index = options.indexOf(value)
  const id = React.useId()
  // Keep touch momentum intact when the selected row changes during a scroll.
  React.useLayoutEffect(() => {
    const el = wheel.current
    function align() {
      const height = el.firstElementChild.offsetHeight
      if (Math.round(el.scrollTop / height) !== index) el.scrollTop = index * height
    }
    if (el.offsetHeight) return align()
    // The parent dialog opens after its children mount.
    const frame = requestAnimationFrame(align)
    return () => cancelAnimationFrame(frame)
  }, [index])
  return (
    <div className="time-wheel" role="listbox" tabIndex={0} ref={wheel}
      aria-label={label} aria-activedescendant={id + index}
      onScroll={(e) => {
        const el = e.currentTarget
        const next = options[Math.round(el.scrollTop / el.firstElementChild.offsetHeight)]
        if (next !== undefined && next !== value) onChange(next)
      }}
      onKeyDown={(e) => {
        const target = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: options.length - 1 }[e.key]
        if (target === undefined) return
        e.preventDefault()
        if (options[target] !== undefined) onChange(options[target])
      }}>
      {options.map((option, i) => (
        <div key={option} id={id + i} role="option" aria-selected={option === value}
          onClick={() => onChange(option)}>{format(option)}</div>
      ))}
    </div>
  )
}
function DeadlinePicker({ value, onChange }) {
  const { show, say } = useApp()
  const step = 5 * 60000
  const now = Date.now()
  const min = Math.ceil((now + 1000) / step) * step
  const max = Math.floor((now + 366 * 86400000) / step) * step
  const [pick, select] = use(() => Math.ceil((value || min) / step) * step)
  const at = Math.min(max, Math.max(min, pick))
  const day = dayKey(at), today = dayKey(now)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const days = [today, dayKey(+tomorrow)]
  const hour = new Date(at).getHours(), minute = new Date(at).getMinutes()
  const period = Math.floor(hour / 12)
  const first = day === dayKey(min) ? new Date(min) : new Date(day + 'T00:00')
  const last = day === dayKey(max) ? new Date(max) : new Date(day + 'T23:55')
  const hours = Array.from({ length: last.getHours() - first.getHours() + 1 }, (_, i) => first.getHours() + i)
  const periods = [...new Set(hours.map((h) => Math.floor(h / 12)))]
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5).filter((m) =>
    (hour > first.getHours() || m >= first.getMinutes()) && (hour < last.getHours() || m <= last.getMinutes()))
  function choose(date, h, m) {
    const next = new Date(date + 'T00:00')
    select(Math.min(max, Math.max(min, next.setHours(h, m))))
  }
  function confirm() {
    if (at <= Date.now() + 1000) return say('마감 시간을 다시 확인해 주세요.')
    onChange(local(at))
    show(null)
  }
  return (
    <div className="deadline-picker stack">
      <h2 id="deadline-heading">모집 마감 시간 설정</h2>
      <div className="deadline-options">
        {days.map((date, i) => (
          <button key={date} type="button" aria-pressed={date === day} disabled={date < dayKey(min)}
            onClick={() => choose(date, hour, minute)}>{i ? '내일' : '오늘'}</button>
        ))}
        <label className={days.includes(day) ? '' : 'chosen'}>
          <I n="CalendarDays" s={16} /> 날짜 선택
          <input type="date" aria-label="날짜 선택" min={dayKey(min)} max={dayKey(max)} value={day}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid) choose(e.target.value, hour, minute)
            }} />
        </label>
      </div>
      <div className="time-wheels">
        <TimeWheel label="오전 또는 오후" options={periods} value={period}
          format={(v) => v ? '오후' : '오전'} onChange={(v) => choose(day, v * 12 + hour % 12, minute)} />
        <TimeWheel label="시" options={hours.filter((h) => Math.floor(h / 12) === period)} value={hour}
          format={(v) => (v % 12 || 12) + '시'} onChange={(v) => choose(day, v, minute)} />
        <TimeWheel label="분" options={minutes} value={minute}
          format={(v) => String(v).padStart(2, '0') + '분'} onChange={(v) => choose(day, hour, v)} />
      </div>
      <Btn onClick={confirm}>{deadlineText(at)}에 마감</Btn>
    </div>
  )
}
// Only use explicit menu names as a fallback. A set name alone says nothing about its contents.
function menuSideNames(text = '') {
  const sides = []
  const pattern = /치킨\s*무(?!조건)|피클|(?:(?:갈릭|간장|핫|칠리|머스타드|머스터드|랜치|스위트\s*칠리)\s*)?(?:디핑\s*)?소스|(?:(?:코카|펩시)\s*)?(?:제로\s*)?콜라(?!겐)(?:\s*제로)?|(?:칠성\s*)?사이다|감자\s*튀김|감튀|치즈\s*볼|마늘\s*빵|장국|꼬치|단무지|쿨피스|콘샐러드|코울슬로|어니언링|치킨너겟|해시브라운|웨지감자|주먹밥|탕수육|군만두/g
  for (const m of text.matchAll(pattern)) {
    const rest = text.slice(m.index+m[0].length)
    const amount = rest.match(sideAmountStart)?.[0] || ''
    const tail = rest.slice(amount.length)
    if (/^\s*(?:은|는|을|를)?\s*(?:제외|선택\s*안|미선택|없[음이]|안\s*(?:받|먹)|빼|대신|→)/.test(tail)) continue
    if (/^\s*(?:피자|버거|치킨(?!\s*무)|볶음밥|파스타|샌드위치|덮밥|라면|떡볶이)/.test(rest)) continue
    const name = m[0].trim().replace(/\s+/g,' ')
    if (['소스','장국','꼬치'].includes(name) && /[가-힣]/.test(text[m.index-1] || '')) continue
    if (['탕수육','군만두'].includes(name) && !/세트|짜장|짬뽕|사이드|서비스/.test(text)) continue
    const item = name === '감튀' ? '감자튀김' : name
    sides.push(amount ? item+' '+amount.trim() : item)
  }
  return [...new Set(sides)]
}
function orderSides({sideItems,items}) {
  const names = Array.isArray(sideItems) ? sideItems.slice() : []
  for (const item of menuSideNames(items)) {
    if (sameSide(item,items)) continue
    if (!names.some(name => sideKey(name).includes(sideKey(item)))) names.push(item)
  }
  return names.map(item => ({item,mode:'현장 협의',auto:true}))
}
function SideEditor({ sides = [], items = '', onChange }) {
  const [name, setName] = use('')
  const { say } = useApp()
  const options = [...new Set([...menuSideNames(items),'치킨무','콜라','소스','피클'])]
    .filter(item => !sides.some(s => sameSide(s.item,item)))
  function add(item) {
    if (!item) return
    if (sides.some(s => sameSide(s.item,item))) return say('이미 추가한 음식이에요.')
    const rows = [{item,mode:'현장 협의'}]
    const menu = separateMenu(items,rows)
    onChange([...sides,...rows],menu === items ? undefined : menu)
    if (item === name.trim()) setName('')
  }
  function moveToMenu(index) {
    const item = sides[index].item
    const menu = separateMenu(items,[{item}]) === items ? [items,item].filter(Boolean).join(', ') : items
    if (menu.length > 250) return say('메뉴를 250자 이내로 줄인 뒤 다시 시도해 주세요.')
    onChange(sides.filter((_,j) => j!==index),menu)
  }
  return <section className="trade-section">
    <h3>부가 음식 분배 <small>선택</small></h3>
    <small className="trade-hint">부가 음식은 메뉴와 따로 표시돼요. 수량과 분배 방법을 확인해 주세요.</small>
    {sides.map(({item,mode},i) => <div key={item} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(112px,44%) 40px',alignItems:'center',gap:6}}>
      <b style={{overflowWrap:'anywhere'}}>{item}</b>
      <select aria-label={item+' 분배 방법'} value={mode} style={{width:'100%',minWidth:0,padding:'10px 6px',borderRadius:10,fontSize:14}}
        onChange={e => e.target.value === 'main' ? moveToMenu(i) :
          onChange(sides.map((s,j) => j===i ? {item,mode:e.target.value} : s))}>
        {sideModes.map(m => <option key={m}>{m}</option>)}
        <option value="main">메뉴로 이동</option>
      </select>
      <button type="button" aria-label={item+' 삭제'} onClick={() => onChange(sides.filter((_,j) => j!==i))}><I n="X" s={18}/></button>
    </div>)}
    {sides.length < 10 && <>
      <div className="trade-places">{options.map(item => <button key={item} type="button" onClick={() => add(item)}>+ {item}</button>)}</div>
      <div className="flex">
        <input className="grow" style={{minWidth:0}} aria-label="부가 음식 이름" maxLength={24} value={name}
          placeholder="직접 입력 (예: 갈릭 디핑소스)" onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key==='Enter' && !e.nativeEvent.isComposing) {e.preventDefault(); add(name.trim())} }}/>
        <button type="button" className="accent" disabled={!name.trim()} onClick={() => add(name.trim())}>추가</button>
      </div>
    </>}
    {sides.some(s => s.mode==='참여자 수령') && <small>참여자가 여러 명이면 참여자끼리 나눠 받아요.</small>}
  </section>
}
const editorDraftKey = (uid, pid) => 'draft-' + uid + '-' + pid
function DraftResetButton({ busy, restart }) {
  const { page, pid, p, u, route, session, show, say } = useApp()
  const edit = page === 'edit'
  function confirmReset() {
    if (busy.current) return
    show({
      action:'resetDraft',
      title:edit ? '수정한 내용을 되돌릴까요?' : '작성 내용을 초기화할까요?',
      text:edit ? <>저장하지 않은 변경을 지우고<br/>등록된 내용으로 되돌려요.</>
        : <>이 글에 입력한 내용과 사진을 지워요.<br/>다른 초안은 그대로 남아요.</>,
      confirm:edit ? '되돌리기' : '초기화',
      submit() {
        if (busy.current) return
        if (pid === 'lend' || p?.lend) session.screens.delete(route+'/stock')
        else {
          try { localStorage.removeItem(editorDraftKey(u,pid)) }
          catch { return say('저장된 초안을 지우지 못했어요. 다시 시도해 주세요.') }
        }
        show(null)
        restart()
        scrollTo(0,0)
        say(edit ? '등록된 내용으로 되돌렸어요.' : '작성 내용을 초기화했어요.')
      },
    })
  }
  return <button type="button" className="draft-reset" aria-haspopup="dialog" onClick={confirmReset}>
    <I n="History" s={17}/>{edit ? '수정 초기화' : '초기화'}
  </button>
}
function Editor() {
  const { p, u, pid, page, act, say, me, posts } = useApp(),
    revision = ref(p?.revision),
    edit = page === 'edit',
    kind = edit ? p.kind : pid,
    food = kind === 'food',
    key = editorDraftKey(u,pid)
  const { v, sources, change, notice } = useTrade(() => {
    const initial = edit
      ? {
          title: p.title, category: p.category, items: p.items, body: p.body, thumbnail: customThumbnail(p.photo),
          ...(food && {...foodParts(p),splitMode:Bill.plan(p).mode,shares:Bill.plan(p).amounts}),
          place: p.place, at: local(p.at),
          ...(food ? { cap: p.cap, subtotal: p.subtotal, delivery: p.delivery, discount: p.discount }
            : { price: p.price, deposit: p.deposit, end: local(p.end) }),
        }
      : {
          key: crypto.randomUUID(), category: '기타',
          at: local(Date.now() + (food ? 30 : 60) * 60000),
          ...(food ? { cap: 2, delivery: 0, discount: 0 }
            : { deposit: 0, end: local(Date.now() + 4 * hourMs) }),
        }
    let draft
    try { draft = JSON.parse(localStorage.getItem(key)) } catch {}
    if (edit && draft?._revision != null && draft._revision !== revision.current) draft = null
    const { _sources, _revision, ...saved } = draft || {}
    const values = { ...initial, ...saved, account: food ? (edit ? p.account || '' : primaryBank(me)) : '' }
    // Old drafts do not distinguish typed values from suggestions. Preserve them.
    const sources = _sources || Object.fromEntries(Object.keys(edit ? values : saved)
      .filter(k => tradeLabels[k] && filled(values[k])).map(k => [k, 'manual']))
    return { values, sources }
  }, ({ values, sources }) => {
    const { account, ...draft } = values
    const { account: privateSource, ...publicSources } = sources
    try {
      localStorage.setItem(key, JSON.stringify({ ...draft, _sources: publicSources, _revision: revision.current }))
    } catch {}
  })
  const [reading, wait] = use(false),
    [preparing, setPreparing] = use(false),
    [writing, setWriting] = use(false),
    [photo, selectPhoto] = use(null),
    [readError, warnPhoto] = use(''),
    active = ref(true),
    [preview, previewSet] = use(false)
  const input = tradeInput(v, change, sources)
  const bill = food && splitBill(v)
  const title = v.title?.trim() || v.items?.trim().slice(0, 45) || ''
  const category = sources.category === 'manual' ? v.category : suggestCategory(kind, title, v.items, v.category)
  const places = [...new Set(posts.filter(x => x.host === u && !x.deleted && x.place)
    .sort((a,b) => b.created - a.created).map(x => x.place))].slice(0, 3)
  React.useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  async function pickThumbnail(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setPreparing(true)
    try {
      const thumbnail = await stockImage(file)
      if (active.current) change({ thumbnail })
    } catch {
      if (active.current) say('8MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.')
    } finally {
      setPreparing(false)
    }
  }
  async function read(file) {
    selectPhoto(null)
    warnPhoto('')
    wait(true)
    try {
      let result
      if (aiReady()) {
        try {
          const data = await window.ericaWeb.askAi({ task: 'receipt', image: await aiImage(file) })
          if (data.items || data.subtotal || data.total) result = data
        } catch { /* Keep on-device recognition available on a network or quota failure. */ }
      }
      const fallback = aiReady() && !result
      if (!result || result.total == null || result.subtotal == null ||
          (result.discount > 0 && !result.hasCheckoutPair) ||
          result.subtotal + (result.delivery || 0) - (result.discount || 0) !== result.total) {
        try {
          const { recognizeReceipt } = await import('./receipt.js?v=checkout3')
          const localOrder = await recognizeReceipt(file, menuSideNames)
          if (!result) result = localOrder
          else if (localOrder.hasCheckoutPair && localOrder.subtotal && localOrder.total && localOrder.discount &&
              localOrder.subtotal + (localOrder.delivery ?? result.delivery ?? 0) - localOrder.discount === localOrder.total &&
              (result.total == null || result.total === localOrder.total)) {
            const {subtotal,discount,total,delivery} = localOrder
            result = {...result,subtotal,discount,total,delivery:delivery ?? result.delivery}
          }
        } catch (error) {
          if (!result) throw error
        }
      }
      if (!active.current) return
      const keys = ['items','subtotal','delivery','discount','total'].filter(k => result[k] != null)
      if (!keys.length) return warnPhoto('메뉴와 최종 금액이 보이도록 주문 화면을 잘라 다시 올려 주세요.')
      const fields = Object.fromEntries(keys.map(k => [k, result[k]]))
      const used = change({ ...fields, sides:orderSides(result) }, 'photo')
      if (!used.length) return say('직접 입력한 값은 그대로 유지했어요.')
      say(fallback ? '기기에서 사진을 읽었어요. 금액을 확인해 주세요.' : '빈칸은 직접 입력해 주세요.')
    } catch {
      if (active.current) warnPhoto('사진을 읽지 못했어요. 다른 사진을 선택하거나 아래에 직접 입력해 주세요.')
    } finally {
      wait(false)
    }
  }
  async function submit(e) {
    e.preventDefault()
    if (reading || writing || photo || preparing) return
    function invalid(selector, message) {
      previewSet(false)
      requestAnimationFrame(() => document.querySelector('.trade-form ' + selector)?.focus())
      say(message)
    }
    const allocation = food && shareDraft(v,bill)
    if (food && v.splitMode==='fixed' && !allocation.ok)
      return invalid('.share-editor input','개인별 금액과 합계를 확인해 주세요.')
    let body = v.body || ''
    if (food) {
      try { body = Bill.encode(sideBody(body,v.sides),v.splitMode,allocation.amounts) }
      catch(e) { return invalid('textarea',e.message) }
    }
    if (body.length > 700) return invalid('textarea', '분배 조건을 포함해 700자까지 가능해요. 설명을 ' + (body.length-700) + '자 줄여 주세요.')
    const issue = scheduleIssue(v, food)
    if (issue) return invalid(food ? '.deadline-open' : issue.startsWith('반납') ? '[name=end]' : '[name=at]', issue)
    if (food && (!bill.valid || bill.mismatch))
      return invalid(bill.mismatch ? '[name=total]' : '[name=subtotal]', '메뉴 합계 + 배달비 − 할인과 총액이 일치해야 해요.')
    if (food && !filled(v.account)) return invalid('[name=account]', '입금 계좌를 입력해 주세요.')
    if (!preview) {
      previewSet(true)
      scrollTo(0, 0)
      return
    }
    const data = {
      key: v.key, title, category, items: v.items, place: v.place, kind, body,
      pid, revision: revision.current, at: Date.parse(v.at), thumbnail: v.thumbnail || '',
      ...(food ? {
        cap: +v.cap, subtotal: +bill.subtotal, delivery: +v.delivery, discount: +v.discount,
        total: +bill.total, account: v.account,
      } : { price: +v.price, deposit: +v.deposit, end: Date.parse(v.end) }),
    }
    const result = await act(edit ? 'edit' : 'create', data, edit ? '변경했어요.' : '등록했어요.')
    if (result) {
      try { localStorage.removeItem(key) } catch {}
      location.replace('#detail/' + (result.created || pid))
    }
  }
  if (!me.verified && !me.guest) return <Empty title="로그인 후 작성할 수 있어요" />
  return (
    <form className="stack narrow trade-form" onSubmit={submit}>
      {preview ? (
        <>
          <h2>{title}</h2>
          {v.thumbnail && <div className="stock-photo"><img src={v.thumbnail} alt="선택한 썸네일" /></div>}
          <Details
            data={{
              카테고리: category,
              장소: v.place,
              ...(food ? foodSchedule(Date.parse(v.at)) : { 일정: date(Date.parse(v.at)) + ' ~ ' + date(Date.parse(v.end)) }),
              내용: v.items,
              ...(food ? {
                인원: v.cap + '명',
                '할인 전 메뉴': money(bill.subtotal),
                배달비: money(v.delivery),
                '적용 할인': money(v.discount),
                총액: money(bill.total),
                ...(v.splitMode==='ask' ? {정산:'협의 후 결정'} : v.splitMode==='fixed' ?
                  Object.fromEntries(shareDraft(v,bill).amounts.map((a,i)=>[seatName(i),money(a)])) :
                  {'1인 부담': money(bill.share), ...(bill.remainder > 0 && { '파티장 부담': money(bill.share + bill.remainder) })}),
                계좌: v.account,
              } : { 대여료: money(v.price), 보증금: money(v.deposit), '처음 보낼 금액': money(+v.price + +v.deposit) }),
            }}
          />
          {food && <SideSummary sides={v.sides} />}
          {v.body && <p>{v.body}</p>}
          <Btn kind="sub" onClick={() => { previewSet(false); scrollTo(0,0) }}>다시 수정</Btn>
        </>
      ) : (
        <>
          <div className="trade-tools">
            {aiReady() && <AiWriter kind={kind} disabled={reading} onBusy={setWriting} apply={fields => change(fields, 'ai')} />}
            {food && <Upload onReceipt={selectPhoto} reading={reading} disabled={writing} />}
            {photo && <ReceiptCrop file={photo} cancel={() => selectPhoto(null)} confirm={read} />}
            {readError && <small className="trade-warning" role="alert">{readError}</small>}
            {food && aiReady() && <small id="receipt-notice">
              미리보기에서 선택한 영역만 외부로 전송해요. 주소·연락처·결제 정보는 잘라내 주세요.
            </small>}
            {notice && <div className="trade-assist">
              {notice}
              <button type="submit" className="accent" disabled={reading || writing}>
                {(!filled(v.items) || !filled(v.place) || (food ? !filled(v.account) || !bill.valid : !filled(v.price)))
                  ? '남은 입력칸으로 이동' : '미리보기로 이동'}
                <I n="ArrowRight" s={16} />
              </button>
            </div>}
          </div>
          <div className="trade-section">
            <h3>{food ? '함께 주문할 음식' : '빌리고 싶은 물건'}</h3>
            {input('items', food ? '메뉴와 수량' : '물품과 구성품', 'text', {
              maxLength: 250, placeholder: food ? '예) 페퍼로니 피자 L 한 판' : '예) 공학용 계산기 1개',
            })}
            <div className="stock-photo">
              {v.thumbnail && <img src={v.thumbnail} alt="선택한 썸네일" />}
              <label>
                <I n="Camera" s={21}/>{preparing ? '준비 중…' : v.thumbnail ? '사진 변경' : '썸네일 추가 (선택)'}
                <input type="file" aria-label="글 썸네일" accept="image/jpeg,image/png,image/webp"
                  disabled={preparing} onChange={pickThumbnail} />
              </label>
              {v.thumbnail && <button type="button" disabled={preparing} onClick={() => change({ thumbnail: '' })}>기본값으로</button>}
            </div>
            <small className="trade-hint">{v.thumbnail
              ? '게스트를 포함한 모든 로그인 사용자에게 공개돼요. 개인정보가 없는지 확인해 주세요.'
              : '사진을 선택하지 않으면 카테고리 기본 이미지를 사용해요.'}</small>
          </div>
          {food ? (
            <>
              <SideEditor items={v.items || ''} sides={v.sides} onChange={(sides,items) =>
                change(items != null && items !== v.items ? {sides,items} : {sides})} />
              <SplitFields v={v} change={change} bill={bill} sources={sources} />
              <ShareEditor v={v} bill={bill} change={change}/>
              <FoodDeadline value={v.at} source={sourceMark(sources,'at')} onChange={at => change({ at })} />
            </>
          ) : <RentalFields v={v} change={change} sources={sources} />}
          <div className="trade-section">
            {input('place', food ? '수령 장소' : '거래 장소', 'text', { placeholder: '건물과 만날 지점을 적어 주세요' })}
            {!!places.length && <div className="trade-places" role="group" aria-label="최근 사용한 장소">
              {places.map(place => <button type="button" key={place} aria-pressed={v.place === place}
                onClick={() => change({ place })}><I n="MapPin" s={14}/>{place}</button>)}
            </div>}
            {food && (me.bankBook?.entries?.length || edit ? (
              <ExtraFields kind="bank-extra" reveal={!filled(v.account)}>
                <summary>입금 계좌 <span>{filled(v.account) ? '선택됨 · 변경' : '입력 필요'}</span></summary>
                <BankPicker value={v.account} onChange={account => change({ account })} food />
              </ExtraFields>
            ) : <BankPicker value={v.account} onChange={account => change({ account })} food />)}
            <ExtraFields kind="post-extra" reveal={edit || !!v.body || !!v.title}>
              <summary>제목·분류·설명 <span>{category}{sources.category !== 'manual' && ' · 추천'}</span></summary>
              <div className="trade-section">
                {input('title', '제목 (선택)', 'text', {
                  required: false, 'aria-label': '제목',
                  placeholder: v.items?.trim().slice(0, 45) || (food ? '함께 주문할 음식은 무엇인가요?' : '어떤 물건이 필요하세요?'),
                })}
                {!filled(v.title) && <small className="trade-hint">비워 두면 메뉴나 물품을 제목으로 사용해요.</small>}
                <Dropdown label="카테고리" value={category} onChange={category => change({ category })}
                  options={cats[kind].map(c => [c, c])} />
                <label>상세 설명 (선택)
                  {sources.body === 'ai' && <span className="input-source">자동 입력</span>}
                  <textarea value={v.body || ''} maxLength="700" rows={2}
                    placeholder="함께 거래할 분에게 알려주세요."
                    onChange={(e) => change({ body: e.target.value })} />
                </label>
              </div>
            </ExtraFields>
          </div>
        </>
      )}
      {!food && !edit && <MatchPanel draft item={{...v,title,category,at:Date.parse(v.at),end:Date.parse(v.end)}}/>}
      <Btn type="submit" disabled={reading || writing || preparing}>
        {preview ? (edit ? '수정 완료' : '등록하기') : '내용 확인'}
      </Btn>
    </form>
  )
}
