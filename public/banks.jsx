// Only this text is attached to a trade. The memo and other accounts stay private.
const bankText = (entry) => entry.bank + ' ' + entry.number + ' (예금주 ' + entry.holder + ')'
function primaryBank(me) {
  const first = me.bankBook?.entries[0]
  return first ? bankText(first) : ''
}
async function copyBank(text, say) {
  const number = text.match(/\d[\d-]{4,}\d/)?.[0]
  try {
    await navigator.clipboard.writeText(number ? number.replace(/-/g, '') : text)
    say(number ? '계좌번호를 복사했어요.' : '계좌를 복사했어요.')
  } catch {
    say('계좌번호를 길게 눌러 복사해 주세요.')
  }
}
function BankMenuItem() {
  return <ProfileItem icon="Landmark" onClick={() => go('banks')}>입금 계좌 관리</ProfileItem>
}
function BankAccounts() {
  const { me, show, act, say, demo } = useApp()
  const { revision = 0, entries = [] } = me.bankBook || {}
  const edit = (index) => show({
    action: 'bankBook', index, bookRevision: revision, entry: entries[index],
  })
  if (me.banksUnavailable)
    return <Empty icon="Landmark" title="계좌 목록을 불러올 수 없어요" sub="잠시 후 새로고침해 주세요." />
  return (
    <div className="narrow stack bank-page">
      <p className="muted">대표계좌는 반띵 파티를 만들거나 물건을 빌려줄 때 자동으로 선택돼요.</p>
      {demo && <p className="red">데모에서는 예시 계좌만 사용해 주세요.</p>}
      {!entries.length && (
        <Empty icon="Landmark" title="등록한 계좌가 없어요" sub="처음 추가한 계좌가 대표계좌가 돼요." />
      )}
      {entries.map((entry, i) => (
        <article className={'bank-card' + (i === 0 ? ' primary-bank' : '')} key={i}>
          <div className="flex">
            <span className="bank-icon"><I n="Landmark" s={20} /></span>
            <h3>{entry.bank}</h3>
            {i === 0 && <strong className="bank-badge">대표계좌</strong>}
            <button className="end bank-edit" onClick={() => edit(i)}>수정</button>
          </div>
          <strong className="bank-number">{entry.number}</strong>
          <small>예금주 {entry.holder}{entry.memo && ' · ' + entry.memo}</small>
          <div className="bank-buttons">
            <button onClick={() => copyBank(entry.number, say)}><I n="Copy" s={16} />계좌번호 복사</button>
            {i !== 0 && (
              <button className="accent" onClick={() => act('bankBook',
                { operation: 'primary', index: i, bookRevision: revision }, '대표계좌를 변경했어요.')}>
                대표계좌로 지정
              </button>
            )}
          </div>
        </article>
      ))}
      {entries.length < 10
        ? <Btn onClick={() => edit(-1)}><I n="Plus" s={19} />계좌 추가</Btn>
        : <small>계좌는 최대 10개까지 등록할 수 있어요.</small>}
      <small>계좌 목록과 메모는 나만 볼 수 있어요. 거래 상대에게는 선택한 계좌의 은행, 계좌번호, 예금주만 표시돼요.</small>
    </div>
  )
}
function BankForm({ index, bookRevision, entry }) {
  const { act, me } = useApp()
  const [removing, confirm] = use(false)
  const [busy, wait] = use(false)
  const mandatory = !me.bankBook?.entries.length || index === 0
  async function save(e) {
    e.preventDefault()
    if (busy || removing) return
    const data = Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    await act('bankBook', {
      operation: 'save', index, bookRevision, ...data, primary: mandatory || !!data.primary,
    }, '계좌를 저장했어요.')
    wait(false)
  }
  return (
    <form className="stack" autoComplete="off" onSubmit={save}>
      <h2>{entry ? '계좌 수정' : '계좌 추가'}</h2>
      <Field label="은행" name="bank" defaultValue={entry?.bank} maxLength={20} placeholder="은행명" />
      <Field label="계좌번호" name="number" inputMode="numeric" defaultValue={entry?.number}
        maxLength={30} placeholder="숫자 또는 하이픈 포함" />
      <Field label="예금주" name="holder" defaultValue={entry?.holder} maxLength={20} />
      <Field label="메모 (선택)" name="memo" defaultValue={entry?.memo} required={false}
        maxLength={30} placeholder="예시 · 반띵용, 대여용" />
      <label className="flex">
        <input type="checkbox" name="primary" defaultChecked={mandatory} disabled={mandatory} />
        대표계좌로 사용
      </label>
      {entry && <small>수정하거나 삭제해도 이미 등록한 거래의 입금 계좌는 바뀌지 않아요.</small>}
      {removing ? (
        <>
          <b>이 계좌를 삭제할까요?</b>
          {index === 0 && me.bankBook?.entries.length > 1 && <small>다음 계좌가 대표계좌로 지정돼요.</small>}
          <div className="flex">
            <Btn kind="sub" onClick={() => confirm(false)}>취소</Btn>
            <Btn onClick={() => act('bankBook', { operation: 'remove', index, bookRevision }, '계좌를 삭제했어요.')}>삭제 확인</Btn>
          </div>
        </>
      ) : (
        <div className="flex">
          {entry && <button type="button" className="red bank-remove" onClick={() => confirm(true)}>삭제</button>}
          <Btn type="submit" disabled={busy}>{busy ? '저장 중…' : '저장'}</Btn>
        </div>
      )}
    </form>
  )
}
function BankPicker({ value, onChange, food }) {
  const { me } = useApp()
  const entries = me.bankBook?.entries || []
  const [original] = use(value)
  const [manual, setManual] = use(!value)
  const label = '입금 계좌'
  const options = entries.map((x, i) => [bankText(x),
    (i === 0 ? '대표 · ' : '') + (x.memo ? x.memo + ' · ' : '') + x.bank + ' ' + x.number])
  for (const old of [original, manual ? '' : value]) {
    if (old && !options.some(([text]) => text === old)) options.push([old, '기존 계좌 · ' + old])
  }
  return (
    <div className="bank-picker">
      {options.length > 0 && (
        <Dropdown label={label} value={manual ? '' : value}
          options={[...options, ['', '직접 입력']]}
          onChange={(text) => {
            setManual(!text)
            onChange(text)
          }}
        />
      )}
      {manual || !options.length ? (
        <Field name="account" label={options.length ? '계좌 직접 입력' : label} value={value}
          onChange={(e) => onChange(e.target.value)} autoComplete="off" maxLength={70}
          placeholder="은행명, 계좌번호, 예금주" />
      ) : (
        <>
          <input type="hidden" name="account" value={value} />
          <small>{value}</small>
        </>
      )}
      <small>{food ? '파티 참여자' : '빌리는 사람'}는 송금 단계부터 계좌를 확인할 수 있어요.</small>
      {!entries.length && <small>내 프로필에서 자주 쓰는 입금 계좌를 등록할 수 있어요.</small>}
    </div>
  )
}
