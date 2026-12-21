// Keep the assignment readable in older clients, within the existing post body.
const sideModes = ['작성자 수령', '참여자 수령', '함께 나누기', '현장 협의']
const sideHeader = '[부가 음식 분배]'
function sideBody(body, sides) {
  if (!sides?.length) return body || ''
  return [body?.trim(), sideHeader, ...sides.map(({item,mode}) => item + ' · ' + mode)].filter(Boolean).join('\n')
}
function foodParts(p) {
  const body = p.kind==='food' && !p.npc ? Bill.plan(p).body : p.body || ''
  if (p.kind !== 'food') return {body, sides:[]}
  if (p.npc) return {body, sides:p.sides || []}
  const lines = body.split('\n')
  const at = lines.lastIndexOf(sideHeader)
  if (at < 0 || at === lines.length-1) return {body, sides:[]}
  const sides = []
  for (const row of lines.slice(at+1)) {
    const split = row.lastIndexOf(' · ')
    const item = row.slice(0,split), mode = row.slice(split+3)
    if (split < 1 || !sideModes.includes(mode)) return {body, sides:[]}
    sides.push({item,mode})
  }
  return {body:lines.slice(0,at).join('\n'),sides}
}
function SideRows({ sides }) {
  return sides.map(({item,mode}) => <div key={item} className="side-row">
    <span>{item}</span><b>{mode}</b>
  </div>)
}
function SideSummary({ sides }) {
  if (!sides?.length) return null
  return <section className="deal-group"><h3>부가 음식 분배</h3><SideRows sides={sides}/></section>
}
function Details({ data }) {
  return (
    <dl>
      {Object.entries(data).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const dayKey = (at) => local(at).slice(0, 10)
const deadlineClock = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', hour12: true })
function deadlineText(at) {
  const now = new Date()
  const today = dayKey(+now)
  const tomorrow = dayKey(now.setDate(now.getDate() + 1))
  const day = dayKey(at)
  const label = day === today ? '오늘' : day === tomorrow ? '내일' :
    new Date(at).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
  return label + ' ' + deadlineClock.format(at)
}
function foodSchedule(at) {
  return { '모집 마감': deadlineText(at), '주문 예정': '인원 모집 및 입금 확인 후' }
}
function StarRating() {
  const [stars, setStars] = use(5)
  const beforeDrag = ref(5)
  function rate(e) {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const star = Math.floor(5 * (e.clientX - left) / width) + 1
    setStars(Math.max(1, Math.min(star, 5)))
  }
  function keyDown(e) {
    const scores = {
      ArrowRight: Math.min(5, stars + 1), ArrowUp: Math.min(5, stars + 1),
      ArrowLeft: Math.max(1, stars - 1), ArrowDown: Math.max(1, stars - 1),
      Home: 1, End: 5,
    }
    if (!Object.hasOwn(scores, e.key)) return
    e.preventDefault()
    setStars(scores[e.key])
  }
  return (
    <div className="rating">
      <div className="flex">매너 점수 <strong className="accent end">{stars}점</strong></div>
      <input type="hidden" name="stars" value={stars} />
      <div
        className="rating-stars" role="slider" tabIndex={0} aria-label="매너 점수"
        aria-valuemin={1} aria-valuemax={5} aria-valuenow={stars} aria-valuetext={stars + '점'}
        onKeyDown={keyDown}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          beforeDrag.current = stars
          e.currentTarget.setPointerCapture(e.pointerId)
          rate(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) rate(e)
        }}
        onPointerCancel={() => setStars(beforeDrag.current)}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={n <= stars ? 'filled' : ''}>
            <I n="Star" s={34} fill="currentColor" />
          </span>
        ))}
      </div>
    </div>
  )
}
function Sheet({ type: t }) {
  const { show, run, p, say, toast, me, act } = useApp(),
    revision = ref(p?.revision),
    dialog = ref(),
    [submitting, setSubmitting] = use(false),
    [failed, setFailed] = use(false),
    [image, set] = use(''),
    [avatar, setAvatar] = use(),
    [readingPhoto, setReadingPhoto] = use(false)
  effect(() => {
    dialog.current.showModal()
    return () => dialog.current?.close()
  }, [])
  async function submit(e) {
    e.preventDefault()
    if (submitting) return
    if (t.action === 'deleteAccount') {
      const confirm = new FormData(e.currentTarget).get('confirm')
      if (confirm !== '삭제') return say('삭제를 정확히 입력해 주세요.')
      setSubmitting(true)
      try {
        const result = await act('deleteAccount',{uid:t.uid,confirm})
        if (result && !result.deletionPending) {
          location.replace('#login')
          say('계정을 삭제했어요.')
        }
      } finally { setSubmitting(false) }
      return
    }
    if (t.action === 'clearChat') {
      setSubmitting(true)
      try {
        const route = location.hash
        const ok = await act('clearChat', { pid: t.pid, room: t.room, at: t.at, revision:t.revision }, '대화를 삭제했어요.')
        if (ok && location.hash === route && route.startsWith('#chat/')) location.replace('#chats')
      } finally {
        setSubmitting(false)
      }
      return
    }
    if (p && revision.current !== p.revision) {
      show(null)
      return say('거래가 변경됐어요. 조건을 다시 확인해 주세요.')
    }
    if (t.submit || t.action === 'accept') {
      setSubmitting(true)
      setFailed(false)
      try {
        if (t.submit) return await t.submit()
        const result = await run('accept', {}, '거래가 확정됐어요.')
        if (!result) setFailed(true)
      } finally {
        setSubmitting(false)
      }
      return
    }
    const data = Object.fromEntries(new FormData(e.target))
    if (t.action === 'name') {
      if (!readingPhoto) return act('name', { name: data.name, avatar }, '저장했어요.')
      return
    }
    for (const k of ['amount', 'actual', 'stars']) if (k in data) data[k] = +data[k]
    if (t.amount != null && data.amount !== t.amount)
      return say('금액이 일치하지 않아요. 다시 확인해 주세요.')
    const ok = await run(
      t.action,
      { ...data, splitSeq:t.splitSeq, target: t.target, rid: t.rid, image },
      t.action === 'report' ? '신고를 접수했어요.' : '처리했어요.',
    )
    if (ok && t.action === 'delete') go('rent')
  }
  return (
    <dialog
      ref={dialog}
      className={t.action === 'deadline' ? 'deadline-sheet' : undefined}
      aria-label={['clearChat','resetDraft','deleteAccount','guestLogout'].includes(t.action) ? t.title : undefined}
      aria-labelledby={t.action === 'deadline' ? 'deadline-heading' : undefined}
      onCancel={e => submitting ? e.preventDefault() : show(null)}
      onClick={(e) => {
        if (!submitting && e.target === dialog.current) show(null)
      }}
    >
      <div className="sheet">
        {toast && (
          <div role="status" className="toast">
            {toast}
          </div>
        )}
        {!submitting && <Icon n="X" label="닫기" onClick={() => show(null)} />}
        {t === 'create' || t === 'createRent' ? (
          <>
            <h2>어떤 글을 쓸까요?</h2>
            {[
              ...(t === 'create' ? [['Pizza', '반띵 파티 만들기', 'food']] : []),
              ['Package', '물건 빌려주기', 'lend'],
              ['Search', '필요한 물건 구하기', 'rent'],
            ].map(([n, l, k]) => (
              <button className="line" key={k} onClick={() => go('new/' + k)}>
                <I n={n} />
                {l}
                <I n="ChevronRight" />
              </button>
            ))}
          </>
        ) : t.action === 'deadline' ? (
          <DeadlinePicker value={t.value} onChange={t.onChange} />
        ) : t === 'terms' ? (
          <Terms />
        ) : t.action === 'bankBook' ? (
          <BankForm {...t} />
        ) : t.action === 'guestLogout' ? (
          <div className="stack">
            <h2>{t.title}</h2>
            <p>다시 로그인하면 새 게스트 계정이 만들어져요. 지금 계정의 채팅과 거래 내역에 다시 접근할 수 없어요.</p>
            <p>등록한 글은 남아 있어요. 거래를 마치고 필요하면 로그아웃 전에 계정을 삭제해 주세요.</p>
            <div className="flex">
              <Btn kind="sub" onClick={() => show(null)}>취소</Btn>
              <Btn onClick={async () => { if (await act('logout')) go('login') }}>로그아웃</Btn>
            </div>
          </div>
        ) : t.action === 'deleteAccount' ? (
          <WithdrawalGate key={t.uid} uid={t.uid} cancel={() => show(null)} submitting={submitting}>
            <form className="stack" onSubmit={submit}>
              <h2>{t.title}</h2>
              <p>프로필과 저장한 계좌를 삭제하고 작성한 모집 글과 대여 물건을 모두 내려요. 삭제 후에는 복구할 수 없어요.</p>
              <ul className="withdraw-note">
                <li>상대방의 채팅에는 이전 메시지가 남고, 내 이름은 <b>삭제된 사용자</b>로 바뀌어요.</li>
                <li>미확정 문의는 종료하고 참여 중인 모집에서는 나가요. 이미 보낸 메시지와 거래 후기, 신고 기록은 남아요.</li>
                <li>정산과 반납, 확정된 예약은 먼저 완료하거나 취소해 주세요.</li>
              </ul>
              <label>계속하려면 <b>삭제</b>를 입력해 주세요.
                <input name="confirm" autoComplete="off" placeholder="삭제" required pattern="삭제" disabled={submitting}/>
              </label>
              <div className="flex">
                <Btn kind="sub" disabled={submitting} onClick={() => show(null)}>취소</Btn>
                <Btn type="submit" kind="delete-chat" disabled={submitting} aria-busy={submitting}>
                  {submitting ? '삭제 중…' : '계정 삭제'}
                </Btn>
              </div>
            </form>
          </WithdrawalGate>
        ) : (
          <form className="stack" onSubmit={submit}>
            <h2>{t.title}</h2>
            {t.action === 'name' && (
              <>
                {(me.verified || me.guest) && (
                  <div className="account-hero photo-editor">
                    <Avatar user={{ ...me, avatar: avatar ?? me.avatar }} />
                    <div className="flex">
                      <Upload avatar onFile={setAvatar} onBusy={setReadingPhoto} />
                      {(avatar ?? me.avatar) && (
                        <button type="button" className="muted" disabled={readingPhoto} onClick={() => setAvatar('')}>
                          사진 삭제
                        </button>
                      )}
                    </div>
                    <small>프로필 사진과 닉네임은 게스트를 포함한 모든 로그인 사용자에게 보여요.</small>
                  </div>
                )}
                <Field label="닉네임" name="name" maxLength={12} defaultValue={me.name} />
              </>
            )}
            {t.text && <p>{t.text}</p>}
            {t.input && (
              <label>
                {t.input}
                <textarea
                  required
                  maxLength={200}
                  name={t.action === 'pickup' ? 'notice' : t.action === 'resolve' ? 'result' : 'reason'}
                />
              </label>
            )}
            {t.amount != null && (
              <Field label={'실제 금액 입력 · ' + money(t.amount)} name="amount" type="number" inputMode="numeric" min="0" />
            )}
            {t.action === 'review' && (
              <>
                <StarRating />
                <Field name="text" label="후기" maxLength={160} />
              </>
            )}
            {t.action === 'order' && (
              <>
                <Field
                  label="실제 총액"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  name="actual"
                  defaultValue={p.subtotal + p.delivery - p.discount}
                />
                <label>배달 예정 시간 (선택)
                  <input name="eta" maxLength={40} placeholder="예) 오후 6시 30분" />
                </label>
                <Upload onFile={set} />
                {image && <img className="proof" src={image} />}
                <Privacy />
              </>
            )}
            {failed && <small role="alert">수락 여부를 확인하지 못했어요. 최신 거래 상태를 확인한 뒤 다시 시도해 주세요.</small>}
            {t.action === 'resetDraft' ? <div className="flex">
              <Btn kind="sub" disabled={submitting} onClick={() => show(null)}>취소</Btn>
              <Btn type="submit" kind="reset-draft" disabled={submitting}>{t.confirm}</Btn>
            </div> : t.action === 'clearChat' ? <div className="flex">
              <Btn kind="sub" disabled={submitting} onClick={() => show(null)}>취소</Btn>
              <Btn type="submit" kind="delete-chat" disabled={submitting} aria-busy={submitting}>
                {submitting ? '삭제 중…' : '삭제'}
              </Btn>
            </div> : <Btn type="submit" disabled={readingPhoto || submitting} aria-busy={submitting} aria-live="polite">
              {submitting ? (t.action === 'accept' ? '거래 확정 중…' : '채팅방 여는 중…')
                : t.action === 'name' ? '저장' : t.action === 'accept' ? '거래 수락' : '확인'}
            </Btn>}
          </form>
        )}
      </div>
    </dialog>
  )
}

function Privacy() {
  return (
    <label className="flex">
      <input type="checkbox" required />
      주소·연락처·결제 정보가 보이지 않도록 가렸어요.
    </label>
  )
}
function Upload({ onFile, avatar = false, onBusy, onReceipt, reading = false, disabled = false }) {
  const { say } = useApp()
  async function load(e) {
    const f = e.target.files[0]
    if (!f) return
    e.target.value = ''
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 8000000)
      return say('JPG, PNG, WebP 형식의 8MB 이하만 가능해요.')
    if (onReceipt) return onReceipt(f)
    onBusy?.(true)
    try {
      const img = await createImageBitmap(f),
        c = document.createElement('canvas'),
        r = Math.min(1, 1700 / Math.max(img.width, img.height))
      c.width = avatar ? 160 : img.width * r
      c.height = avatar ? 160 : img.height * r
      const g = c.getContext('2d')
      g.fillStyle = 'white'
      g.fillRect(0, 0, c.width, c.height)
      if (avatar) {
        const size = Math.min(img.width, img.height)
        g.drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 160, 160)
      } else g.drawImage(img, 0, 0, c.width, c.height)
      img.close()
      if (!avatar) return onFile(c.toDataURL('image/jpeg', 0.87))
      for (const quality of [0.82, 0.65, 0.45, 0.25]) {
        const jpeg = c.toDataURL('image/jpeg', quality)
        if (jpeg.length <= 16384) return onFile(jpeg)
      }
      say('사진을 줄이지 못했어요. 다른 사진을 선택해 주세요.')
    } catch {
      say('이미지를 읽지 못했어요. 다른 파일을 선택하세요.')
    } finally {
      onBusy?.(false)
    }
  }
  return (
    <label className="upload">
      <I n="ImagePlus" />
      {avatar ? '사진 변경' : reading ? '주문 내역을 읽고 있어요…' : onReceipt ? '주문 사진으로 채우기' : '주문 화면 첨부'}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={reading || disabled} onChange={load}
        aria-describedby={onReceipt && aiReady() ? 'receipt-notice' : undefined} />
    </label>
  )
}
function Avatar({ user }) {
  return (
    <span className="avatar" aria-hidden="true">
      {user.avatar ? <img src={user.avatar} alt="" /> : Array.from(user.name)[0]}
    </span>
  )
}
function ChatBadge({ count }) {
  if (!count) return null
  return <span className="chat-count" aria-label={'안 읽은 메시지 ' + count + '개'}>{count > 99 ? '99+' : count}</span>
}

function foodPrice(p,u,detail=false) {
  const s=p.split
  if (p.npc && p.mockBill) return '내 부담 '+money(p.mockBill.mine)
  if(!s || s.mode==='even' && !s.pending) return (detail?'1인 ':'')+money(p.price)
  if(s.pending) return '조정 중'
  if(!s.amounts) return '금액 협의'
  if(u && p.members.includes(u)) return '내 부담 '+money(Bill.due(p,u))
  const available=s.amounts.slice(Math.min(p.members.length,p.cap-1))
  const lo=Math.min(...available), hi=Math.max(...available)
  return lo===hi ? money(lo) : lo.toLocaleString('ko-KR')+'~'+money(hi)
}
