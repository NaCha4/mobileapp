// The source travels with each value, including across draft restores. Late AI
// and receipt responses must merge with the latest edits, never a captured form.
const tradeLabels = {
  title: '제목', items: '내용', category: '카테고리', body: '설명', at: '시간', place: '장소',
  cap: '인원', sides: '부가 음식', subtotal: '메뉴 합계', delivery: '배달비', discount: '할인', total: '총액',
  end: '반납', price: '대여료', deposit: '보증금',
}
const filled = value => value != null && String(value).trim() !== ''
const sideUnit = /(?:\d+(?:\.\d+)?\s*(?:ml|l|㎖|리터|개입|개|캔|병|팩|봉|조각|잔|컵|세트|인분|pcs?)|[x×]\s*\d+)/
// A drink can have both a volume and a count, e.g. "콜라 500ml 2병".
const sideQuantity = '(?:\\(' + sideUnit.source + '\\)|' + sideUnit.source + ')(?:\\s*' + sideUnit.source + ')?'
const sideAmountStart = new RegExp('^\\s*'+sideQuantity,'i')
const sideAmount = new RegExp(sideQuantity+'$','i')
const sideKey = item => item.normalize('NFKC').replace(/\s/g,'').replace(/\((\d[^()]*)\)/g,'$1')
  .replace(/^감튀(?=$|\d|[x×(])/i, '감자튀김').toLowerCase()
function sameSide(a,b) {
  const x = sideKey(a), y = sideKey(b)
  // Keep separately ordered sizes distinct, e.g. 콜라 500ml and 콜라 1.25L.
  return x === y || x.replace(sideAmount,'') === y || y.replace(sideAmount,'') === x
}

// Match entire components only. A side called 치즈볼 must not shorten 치즈볼 피자.
// Update only the new array of accepted rows, never the previous draft.
function separateMenu(items, rows) {
  function strip(list) {
    const parts = list.replace(/(\d\s*(?:마리|개|판|세트|인분|조각|병|캔|팩|잔|봉|컵))\s+(?=[가-힣a-z])/gi,'$1,').split(/[,，+·&/\n]/)
    const kept = parts.filter(part => {
      const label = part.trim()
      const index = rows.findIndex(row => sameSide(row.item,label))
      if (index < 0) return true
      const row = rows[index]
      const amount = label.match(sideAmount)?.[0].trim()
      if (amount && !sideAmount.test(row.item)) rows[index] = {...row,item:row.item+' '+amount}
      return false
    })
    return kept.length === parts.length ? list : kept.map(s=>s.trim()).filter(Boolean).join(', ')
  }
  const menu = items.replace(/\s*\(([^()]+)\)/g, (whole,inside) => {
    const rest = strip(inside)
    return rest === inside ? whole : rest ? ' ('+rest+')' : ''
  })
  const result = strip(menu)
  return menu === items ? result : result.replace(/^[\s,，+·&/]+|[\s,，+·&/]+$/g,'')
}
const hourMs = 3600000
const validDuration = ms => ms >= 60000 && ms <= 90 * 24 * hourMs
function suggestCategory(kind, title, items, fallback) {
  // The first item is usually the main one. The AI may only know an older, broader label.
  const text = [items, title].map(s => (s || '').replace(/\s+/g, '')).join(' ')
  let best = cats[kind].includes(fallback) ? fallback : '기타'
  let first = Infinity
  for (const name of cats[kind]) {
    const index = categoryCatalog[kind][name].match?.exec(text)?.index
    if (index < first) {
      best = name
      first = index
    }
  }
  return best
}

function useTrade(initial, save) {
  const [state, set] = use(initial)
  const latest = ref(state)
  function update(next) {
    latest.current = next
    set(next)
    save?.(next)
  }
  function change(patch, source = 'manual') {
    const old = latest.current
    const values = { ...old.values }, sources = { ...old.sources }
    const automatic = source === 'ai' || source === 'photo'
    const before = automatic ? {} : { ...old.before }
    const keys = Object.keys(patch).filter(k => !automatic ||
      (tradeLabels[k] && k !== 'sides' && !['manual','duration'].includes(sources[k]) && !(source === 'ai' && sources[k] === 'photo')))
    // Resolve late responses against the latest choices, including saved posts and edits during upload.
    if (automatic && patch.sides && !(source === 'ai' && sources.sides === 'photo')) {
      const existing = values.sides || []
      // Untouched suggestions belong to the previous order. Keep only confirmed or typed rows.
      const rows = existing.filter(row => !row.auto)
      for (const row of patch.sides) {
        const index = rows.findIndex(s => sameSide(s.item,row.item))
        if (index < 0) {
          if (rows.length < 10) rows.push(row)
        } else if (sideAmount.test(row.item) && !sideAmount.test(rows[index].item)) {
          rows[index] = {...rows[index],item:row.item}
        }
      }
      if (keys.includes('items') && rows.length) {
        const items = separateMenu(patch.items,rows)
        if (items !== patch.items) {
          if (source === 'ai' && patch.title === patch.items.slice(0,36)+' 같이 먹어요')
            patch = {...patch,title:items ? items.slice(0,36)+' 같이 먹어요' : ''}
          patch = {...patch,items}
        }
      }
      if (JSON.stringify(rows) !== JSON.stringify(existing)) {
        patch = {...patch,sides:rows}
        keys.push('sides')
      }
    }
    if (!keys.length) return []
    function put(key, value, origin) {
      if (automatic) before[key] = [values[key], sources[key]]
      else delete before[key]
      values[key] = value
      sources[key] = filled(value) ? origin : undefined
    }
    if (source === 'photo') {
      for (const k of Object.keys(sources)) {
        if (sources[k] === 'photo' && k !== 'sides' && !keys.includes(k)) put(k, ['delivery','discount'].includes(k) ? 0 : undefined, undefined)
      }
    }
    for (const k of keys) put(k, patch[k], k === 'sides' && sources.sides === 'manual' ? 'manual' : source)
    // Only a relative return time follows a changed start. Keep explicit dates fixed.
    if (keys.includes('at') && !keys.includes('end') && values.end &&
        (!sources.end || sources.end === 'duration') && Number.isFinite(Date.parse(values.at))) {
      const duration = Date.parse(old.values.end) - Date.parse(old.values.at)
      put('end', local(Date.parse(values.at) + (validDuration(duration) ? duration : 3 * hourMs)), sources.end)
    }
    update({ values, sources, before, origin: automatic ? source : old.origin })
    return keys
  }
  function undo(only) {
    const old = latest.current
    const values = { ...old.values }, sources = { ...old.sources }
    const before = { ...old.before }
    for (const [key, [value, source]] of Object.entries(old.before)) {
      if (only && key !== only) continue
      values[key] = value
      sources[key] = source
      delete before[key]
    }
    update({ values, sources, before, origin: old.origin })
  }
  const changed = Object.keys(state.before || {})
  const notice = changed.length > 0 && (
    <div className="trade-notice">
      <small role="status">{state.origin === 'photo' ? '주문 사진에서' : '자동으로'} 반영한 조건 · {changed.map(k => tradeLabels[k]).join(', ')}</small>
      <button type="button" className="accent" onClick={() => undo()}>되돌리기</button>
    </div>
  )
  const differences = changed.filter(k => String(state.before[k][0]) !== String(state.values[k]))
  const comparison = differences.length > 0 && <div className="term-changes">
    <b>변경 전후를 확인해 주세요</b>
    {differences.map(k => <div key={k}>
      <span>{tradeLabels[k]}</span>
      <span><del>{termText(k,state.before[k][0])}</del><strong>{termText(k,state.values[k])}</strong></span>
      <button type="button" onClick={() => undo(k)} aria-label={tradeLabels[k] + '만 되돌리기'}>복원</button>
    </div>)}
  </div>
  return { v: state.values, sources: state.sources, change, notice, comparison }
}

function termText(k, value) {
  if (!filled(value)) return '미입력'
  if (k === 'sides') return value.map(s => s.item).join(', ')
  if (k === 'price' || k === 'deposit') return money(value)
  if (k === 'at' || k === 'end') return deadlineText(Date.parse(value))
  return value
}
function sourceMark(sources, name) {
  if (!sources) return null
  return { ai: '자동 입력', photo: '사진', duration: '자동 계산' }[sources[name]] ||
    (!sources[name] && ['at','end','cap','deposit','delivery','discount'].includes(name) ? '기본값' : null)
}
function tradeInput(v, change, sources) {
  return (name, label, type = 'text', props = {}) => {
    const number = type === 'number'
    const input = value => change({ [name]: value })
    return <Field label={label} name={name} type={type} value={v[name] ?? ''} source={sourceMark(sources, name)}
      onChange={e => input(e.target.value)}
      {...(type === 'text' && { maxLength: 45, pattern: '.*\\S.*', title: '공백 외의 내용도 입력해 주세요.' })}
      {...(number && {
        min: 0, max: 10000000, inputMode: 'numeric',
        onFocus: e => { if (e.target.value === '0') e.target.select() },
        onPaste: e => {
          const text = e.clipboardData.getData('text').trim()
          if (/^(?:\d+|\d{1,3}(?:,\d{3})+)\s*원?$/.test(text)) {
            e.preventDefault()
            input(text.replace(/\D/g, ''))
          }
        },
      })}
      {...props} />
  }
}

function scheduleIssue(v, food) {
  const at = Date.parse(v.at)
  if (!(at > Date.now() + 1000)) return food ? '마감 시간을 다시 선택해 주세요.' : '대여 시작은 지금보다 늦게 설정해 주세요.'
  if (at > Date.now() + 366 * 24 * hourMs) return '오늘부터 366일 안으로 선택해 주세요.'
  if (!food && !validDuration(Date.parse(v.end) - at)) return '반납은 대여 시작 후 1분부터 90일 사이로 선택해 주세요.'
  return ''
}
function RentalFields({ v, change, sources, terms = false }) {
  const { p, u } = useApp()
  const lender = terms && p.host !== u
  const input = tradeInput(v, change, sources)
  const start = Date.parse(v.at)
  const duration = Date.parse(v.end) - start
  const issue = scheduleIssue(v, false)
  const valid = ['price','deposit'].every(k => filled(v[k]) && Number.isInteger(+v[k]) && +v[k] >= 0 && +v[k] <= 10000000)
  const sum = +v.price + +v.deposit
  return <>
    <div className="trade-section">
      <h3>대여 일정</h3>
      {input('at', terms ? '대여' : '대여 시작', 'datetime-local')}
      <div className="deadline-options" role="group" aria-label="대여 기간">
        {[1, 3, 6, 24].map(h => (
          <button type="button" key={h} disabled={!Number.isFinite(start)}
            aria-pressed={duration === h * hourMs}
            onClick={() => change({ end: local(start + h * hourMs) }, 'duration')}>
            {h === 24 ? '하루' : h + '시간'}
          </button>
        ))}
      </div>
      {input('end', terms ? '반납' : '반납 예정', 'datetime-local')}
      {issue && <small className="trade-warning" role="status">{issue}</small>}
    </div>
    <div className="trade-section">
      <h3>대여 비용</h3>
      {terms && p.npcLender ? <div className="trade-total" aria-live="polite">
        <b>{valid && !issue ? '예상 대여료 '+money(v.price) : '대여 일정을 확인해 주세요.'}</b>
        <small>{p.period} {money(p.rate)} · 보증금 {money(p.deposit)}</small>
      </div> : <>
      <div className="grid">
        {input('price', terms ? '대여료' : '희망 대여료 (원)', 'number')}
        {input('deposit', terms ? '보증금' : '보증금 (원)', 'number')}
      </div>
      <div className="deadline-options">
        <button type="button" onClick={() => change({price: 0})} aria-pressed={filled(v.price) && +v.price === 0}>무료 대여</button>
        <button type="button" onClick={() => change({deposit: 0})} aria-pressed={filled(v.deposit) && +v.deposit === 0}>보증금 없음</button>
      </div>
      {valid && <div className="trade-total" aria-live="polite">
        <div>{terms && p.npc ? '대여료와 보증금 합계' : lender ? '처음 받을 금액' : '처음 보낼 금액'} <strong>{money(sum)}</strong></div>
        <small>{terms && p.npc ? '채팅에서 수락하면 이 조건으로 확정돼요.' :
          +v.deposit ? '반납 후 ' + (lender ? '돌려줄' : '돌려받을') + ' 보증금 ' + money(v.deposit) + ' 포함' : '보증금 없이 대여해요.'}</small>
      </div>}
      </>}
    </div>
  </>
}

function splitBill(v) {
  const fees = +v.delivery - +v.discount
  const inferred = v.subtotal == null && filled(v.total) && +v.total - fees > 0
  const subtotal = inferred ? +v.total - fees : v.subtotal
  const sum = +subtotal + fees
  const valid = filled(subtotal) && +subtotal > 0 && sum > 0 &&
    [subtotal,v.delivery,v.discount].every(n => Number.isSafeInteger(+n) && +n >= 0 && +n <= 10000000)
  const total = filled(v.total) ? v.total : valid ? sum : ''
  const mismatch = valid && +total !== sum
  const share = valid && !mismatch && Number.isInteger(+v.cap) && +v.cap >= 2 && +v.cap <= 8 ? Math.floor(sum / v.cap) : null
  return { subtotal, total, inferred, sum, valid, mismatch, share, remainder: share == null ? 0 : sum % v.cap }
}
function SplitFields({ v, change, bill, sources }) {
  const input = tradeInput(v, change, sources)
  const { subtotal, total, inferred, sum, valid, mismatch, share, remainder } = bill
  return <div className="trade-section">
    <h3>주문 금액과 인원</h3>
    <small className="trade-hint">메뉴 합계는 할인 전 금액으로, 할인은 실제로 적용된 금액만 입력해 주세요.</small>
    <div className="grid">
      {input('subtotal', '메뉴 합계 (원)', 'number', { min: 1, value: subtotal ?? '', placeholder: '0',
        source: inferred ? '계산' : sourceMark(sources,'subtotal') })}
      <div className="party-count">
        {input('cap', '본인 포함 인원', 'number', { min: 2, max: 8 })}
        {[-1,1].map(step => <button type="button" key={step} aria-label={step < 0 ? '인원 줄이기' : '인원 늘리기'}
          disabled={step < 0 ? +v.cap <= 2 : +v.cap >= 8}
          onClick={() => change({ cap: Math.min(8, Math.max(2, +v.cap + step)) })}>
          <I n={step < 0 ? 'Minus' : 'Plus'} s={16} />
        </button>)}
      </div>
    </div>
    <ExtraFields kind="fee-extra" reveal={!!(+v.delivery || +v.discount || mismatch || v.delivery === '' || v.discount === '')}>
      <summary>배달비·할인 <span>{+v.delivery || +v.discount ? money(v.delivery) + ' / ' + (+v.discount ? '−' : '') + money(v.discount) : '없음'}</span></summary>
      <div className="grid">
        {input('delivery', '배달비 (원)', 'number')}
        {input('discount', '할인 (원)', 'number')}
      </div>
    </ExtraFields>
    {inferred && <small>결제액에서 메뉴 금액을 역산했어요. 할인 전 금액을 직접 입력하면 검산할 수 있어요.</small>}
    <div className="trade-total" aria-live="polite">
      {filled(subtotal) && <small>할인 전 메뉴 {money(subtotal)} + 배달비 {money(v.delivery)} − 적용 할인 {money(v.discount)} = {money(sum)}</small>}
      <div>한 사람당 <strong>{share == null ? '—' : money(share)}</strong></div>
      {share != null && <small>{money(sum)} ÷ {v.cap}명{remainder > 0 && ' · 파티장은 나머지 ' + money(remainder) + ' 추가 부담'}</small>}
      {input('total', '주문 총액 확인 (원)', 'number', {
        required:false, min: 1, max: 20000000, placeholder: '실제 결제 금액 입력',
        onFocus: e => e.target.select(),
      })}
      {valid && !inferred && filled(v.total) && !mismatch && <small role="status">계산한 금액과 입력한 결제액이 일치해요.</small>}
      {valid && !filled(v.total) && <small>주문 화면의 결제 금액을 입력하면 계산 결과와 비교해요.</small>}
      {mismatch ? <>
        <small className="trade-warning" role="alert">입력한 총액과 계산 금액이 {money(Math.abs(+total - sum))} 달라요. 할인 전 금액과 적용된 쿠폰, 배달비를 확인해 주세요.</small>
        {+v.discount > 0 && sum + +v.discount === +total &&
          <small>메뉴 합계에 이미 할인이 반영됐을 수 있어요. 주문서의 할인 전 가격을 확인해 주세요.</small>}
        <button type="button" className="accent" onClick={() => change({ total: null })}>{money(sum)}으로 다시 계산</button>
      </> : !valid && filled(v.subtotal) && <small className="trade-warning">할인을 적용한 총액이 1원 이상이어야 해요.</small>}
    </div>
  </div>
}
