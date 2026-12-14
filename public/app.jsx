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
function Proof({ pid }) {
  const [src, set] = use(''),
    [failure, fail] = use(false)
  effect(() => {
    let alive = true,
      url
    if (window.ericaWeb)
      window.ericaWeb
        .proof(pid)
        .then((result) => {
          if (!alive) return URL.revokeObjectURL(result)
          url = result
          set(result)
        })
        .catch(() => fail(true))
    else set('/proof/' + pid)
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [pid])
  return failure ? (
    <small>주문 사진을 불러오지 못했어요.</small>
  ) : src ? (
    <img className="proof" src={src} alt="주문 인증" />
  ) : (
    <small>사진 불러오는 중…</small>
  )
}
function Detail() {
  const { p, u, users, guard, run, show, me, session, room } = useApp()
  const reviewers = ref()
  effect(() => {
    if (!p.deleted) rememberRecent(session.viewed, p.id)
    if (room === 'review') reviewers.current?.scrollIntoView({ block:'center' })
  }, [p.id, p.deleted, session, room])
  if (p.deleted) return <Empty title="삭제된 글이에요" />
  const host = p.host === u,
    inside = p.members.includes(u),
    food = p.kind === 'food',
    offer = p.offers.includes(u),
    open = p.stage === 'open' && left(p) > 0
  const chat = (x) => go('chat/' + p.id + '/' + (x || ''))
  const role = users[p.host]
  const join = async () => {
    const ok = await run('join', {}, food ? '파티에 참여했어요.' : '대여 의사를 전달했어요.')
    if (ok) chat(food ? '' : u)
  }
  return (
    <div className="narrow stack">
      {food && (
        <div className="cover">
          <Picture x={p} />
        </div>
      )}
      <div>
        <div className="flex">
          <strong className="accent">{status(p)}</strong>
          <span className="muted">
            {p.category}
            {open ? ' · ' + remain(p) : ''}
          </span>
        </div>
        <h2 className="big">{p.title}</h2>
        <div className="price">
          {food ? '1인 ' : '대여료 '}
          {money(p.price)}
          {food && (
            <span className="count">
              <I n="UsersRound" s={17} />
              {p.members.length}/{p.cap}명
            </span>
          )}
        </div>
      </div>
      {inside && !ended(p) && <Progress />}
      {p.reason && <p>취소 사유 · {p.reason}</p>}
      <div className="deal-summary">
        <div><I n="Clock3" s={18}/><span>{food ? '모집 마감' : '대여 시작'}</span><b>{deadlineText(p.at)}</b></div>
        {!food && <div><I n="CalendarClock" s={18}/><span>반납 예정</span><b>{deadlineText(p.end)}</b></div>}
        <div><I n="MapPin" s={18}/><span>{food ? '수령 장소' : '거래 장소'}</span><b>{p.place}</b></div>
      </div>
      <section className="deal-group">
        <h3>{food ? '주문 내역' : '대여 조건'}</h3>
        <Details data={food ? {
          '주문 메뉴': p.items, '주문 예정': foodSchedule(p.at)['주문 예정'],
          '메뉴 합계': money(p.subtotal), 배달비: money(p.delivery),
          ...(p.discount > 0 && { 할인: '−' + money(p.discount) }),
          '예상 총액': money(p.subtotal + p.delivery - p.discount),
        } : {
          구성품: p.items, 대여료: money(p.price), 보증금: money(p.deposit),
          '대여료와 보증금 합계': money(p.price + p.deposit),
        }} />
        {food && <small>메뉴 사진은 예시예요. 총액을 {p.cap}명이 나누고 잔액은 파티장이 부담해요.</small>}
      </section>
      <section className="deal-group">
        <h3>{food ? '파티장' : '대여 요청자'}</h3>
        <div className="flex">
          <button className="flex member-link" onClick={() => go('profile/' + p.host)}>
            <Avatar user={role} />
            <span>
              <b>{role.name}</b>
              <span className="meta">
                {role.verified ? 'ERICA 인증' : '미인증'} · {role.score ? '매너 ★ ' + role.score : '평가 전'}
              </span>
            </span>
            <I n="ChevronRight" s={16} />
          </button>
          {!host && me && (
            <button className="end muted" onClick={() => run('block', { target: p.host })}>
              {me.blocked.includes(p.host) ? '차단 해제' : '차단'}
            </button>
          )}
        </div>
        {p.body && <p>{p.body}</p>}
      </section>
      {p.proof && (
        <details>
          <summary>주문 인증 보기</summary>
          <Proof pid={p.id} />
        </details>
      )}
      {!food && host && (
        <div>
          <h3>대여 문의 {p.offers.length}건</h3>
          {p.offers.map((k) => (
            <div className="line" key={k}>
              <b>{users[k].name}</b>
              <button onClick={() => chat(k)}>채팅</button>
              {open && (
                <button
                  className="accent"
                  onClick={() =>
                    show({ action: 'choose', target: k, title: users[k].name + '님을 선택할까요?' })
                  }
                >
                  상대 선택
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {host && p.stage === 'open' && p.members.length === 1 && (
        <div className="flex">
          <Btn kind="sub" onClick={() => go('edit/' + p.id)}>
            수정
          </Btn>
          {!food && (
            <Btn kind="sub" onClick={() => show({ action: 'delete', title: '요청을 삭제할까요?' })}>
              삭제
            </Btn>
          )}
        </div>
      )}
      {inside && (
        <div className="stack" ref={reviewers}>
          {p.members
            .filter((k) => k !== u)
            .map((k) => (
              <div className="line" key={k}>
                <button onClick={() => go('profile/' + k)}>{users[k].name}</button>
                <button className="muted" onClick={() => run('block', { target: k })}>
                  {me.blocked.includes(k) ? '차단 해제' : '차단'}
                </button>
                {p.stage === 'done' && !p.reviews.some((r) => r.from === u && r.to === k) && (
                  <button
                    className="accent"
                    onClick={() => show({ action: 'review', target: k, title: '거래 후기 남기기' })}
                  >
                    후기 남기기
                  </button>
                )}
              </div>
            ))}
        </div>
      )}
      {p.reviews.map((r) => (
        <p key={r.from + r.to}>
          {users[r.to].name} · ★ {r.stars} {r.text}
        </p>
      ))}
      <div className="flex muted">
        {inside &&
          (host || !food) &&
          ['open', 'pay', 'order', 'delivery', 'terms', 'agree', 'handoff'].includes(p.stage) &&
          !p.checks.length && (
            <button onClick={() => show({ action: 'cancel', title: '거래 취소', input: '취소 사유' })}>
              거래 취소
            </button>
          )}
        {inside && food && !host && ['open', 'pay'].includes(p.stage) && !p.paid[u] && (
          <button onClick={() => show({ action: 'leave', title: '파티를 나갈까요?' })}>
            파티 나가기
          </button>
        )}
        <button
          className="end"
          onClick={() =>
            guard(() => show({ action: 'report', title: '운영자에게 신고', input: '신고 사유와 상황' }))
          }
        >
          신고하기
        </button>
      </div>
      <div className="dock">
        {(food && inside) || (!food && (offer || (host && p.members[1]))) ? (
          <Btn onClick={() => chat(food ? '' : host ? p.members[1] : u)}>
            <I n="MessageCircle" s={19} />
            {food ? '파티 채팅' : '거래 채팅'}
          </Btn>
        ) : !inside ? (
          <Btn
            disabled={!open}
            onClick={() =>
              guard(() =>
                show({
                  title: food ? '반띵에 참여할까요?' : '대여를 제안할까요?',
                  text: p.title + ' · ' + money(p.price),
                  submit: join,
                }),
              )
            }
          >
            {open ? (food ? '파티 참여하기' : '빌려줄 수 있어요') : '모집이 끝났어요'}
          </Btn>
        ) : (
          <Btn onClick={() => go('activity')}>내 활동 보기</Btn>
        )}
      </div>
    </div>
  )
}
function Progress() {
  const { p, u, users, show, run, say } = useApp(),
    food = p.kind === 'food',
    host = p.host === u,
    payer = food ? !host : host,
    amount = food ? p.price : p.price + p.deposit,
    checked = p.checks.includes(u)
  const action = (a, title, params = {}) => (
    <Btn onClick={() => show({ action: a, title, ...params })}>{title}</Btn>
  )
  const terms = (
    <Btn kind="sub" onClick={() => show('terms')}>
      조건 제안·수정
    </Btn>
  )
  const confirm = checked ? (
    <p>상대방의 확인을 기다리고 있어요.</p>
  ) : (
    action('confirm', food ? '음식 수령 완료' : '상태와 구성품 확인 완료', {
      text: food
        ? '음식을 나눠 받았나요?'
        : '구성품과 파손 여부를 확인하세요. 문제가 있다면 확인 전에 채팅으로 조율해 주세요.',
    })
  )
  return (
    <div className="panel stack">
      <h3>
        {status(p)} · {food ? (host ? '파티장' : '파티원') : host ? '대여 요청자' : '물건 소유자'}
      </h3>
      {p.stage === 'open' && (
        <p>
          {left(p) < 1
            ? '모집 시간이 지났어요. 일정을 다시 정하거나 거래를 취소해 주세요.'
            : food
              ? p.cap - p.members.length + '명이 더 모이면 송금할 수 있어요.'
              : '문의한 분과 채팅 후 거래 상대를 선택하세요.'}
        </p>
      )}
      {p.stage === 'terms' && (
        <>
          {terms}
          <small>소유자가 계좌와 대여 조건을 제안한 뒤 양쪽이 동의해야 해요.</small>
        </>
      )}
      {p.stage === 'agree' && (
        <>
          {terms}
          {checked
            ? '상대방의 동의를 기다리고 있어요.'
            : p.account
              ? action('agree', '대여 조건에 동의', {
                  text:
                    date(p.at) +
                    ' ~ ' +
                    date(p.end) +
                    ' · ' +
                    p.place +
                    ' · ' +
                    p.items +
                    ' · ' +
                    money(amount),
                })
              : '물건 소유자가 입금 계좌를 추가해 주세요.'}
        </>
      )}
      {p.stage === 'pay' && (
        <>
          {p.at < Date.now() && (
            <b className="red">예정 시간이 지났어요. 상대방과 진행 여부를 확인하세요.</b>
          )}
          <div className="flex">
            <b>{p.account}</b>
            <button type="button" className="end accent copy-account" onClick={() => copyBank(p.account, say)}>계좌 복사</button>
          </div>
          <p>{money(amount)} · {payer ? '앱 밖에서 직접 송금해 주세요. 송금 표시만으로 돈이 이체되지 않아요.' : '입금 내역을 실제 계좌에서 확인한 뒤 처리해 주세요.'}</p>
          {payer
            ? p.paid[u]
              ? p.paid[u] === 'ok'
                ? '입금 확인 완료'
                : '상대방의 입금 확인 대기 중'
              : action('sent', '송금 완료 표시', { amount })
            : (food ? p.members.slice(1) : [p.host]).map((k) => (
                <div key={k}>
                  <b>{users[k].name}</b> ·{' '}
                  {p.paid[k] === 'sent' ? (
                    <div className="flex">
                      {action('received', '입금 확인', {
                        target: k,
                        text: money(amount) + ' 입금을 실제 계좌에서 확인했나요?',
                      })}
                      {action('reject', '미입금', { target: k })}
                    </div>
                  ) : p.paid[k] === 'ok' ? (
                    '확인 완료'
                  ) : (
                    '송금 대기'
                  )}
                </div>
              ))}
          {!food && !Object.values(p.paid).some(Boolean) && terms}
        </>
      )}
      {p.stage === 'order' &&
        (host ? (
          <>
            <p>배달 앱에서 주문 후 내역을 첨부해 주세요.</p>
            {action('order', '주문 인증하기')}
          </>
        ) : (
          '파티장의 주문 인증을 기다려 주세요.'
        ))}
      {p.stage === 'delivery' &&
        (host
          ? action('pickup', '수령 안내 보내기', { input: '도착 시간과 수령 위치' })
          : '주문 인증이 완료됐어요. 수령 안내를 기다려 주세요.')}
      {p.stage === 'pickup' && <p>{p.notice}</p>}
      {['pickup', 'handoff', 'return'].includes(p.stage) && confirm}
      {p.stage === 'using' && (
        <>
          {date(p.end)}까지 · {p.place}
          {Date.now() > p.end && <b className="red">반납 예정 시간을 지났어요.</b>}
          {host && action('return', '반납 확인 요청')}
        </>
      )}
      {p.stage === 'deposit' &&
        (host ? '보증금 반환 대기' : action('deposit', '보증금 반환 표시', { amount: p.deposit }))}
      {p.stage === 'returned' &&
        (host
          ? action('returned', '보증금 수령 확인', { text: money(p.deposit) + '을 돌려받았나요?' })
          : '수령 확인 대기')}
      {p.stage === 'refund' &&
        (checked || (payer && !p.paid[u])
          ? '환불 처리 중'
          : action('refund', payer ? '환불 수령 확인' : '환불 송금 확인', {
              amount,
              text: '실제 계좌에서 1인당 환불액을 확인하세요.',
            }))}
    </div>
  )
}
const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
function Terms() {
  const { p, u, run, me, page, say, show } = useApp(),
    [chosen, choose] = use(null),
    [pending, wait] = use(false),
    revision = ref(p.revision),
    initialAccount = ref(p.account)
  const account = chosen ?? (p.account || primaryBank(me))
  const stale = revision.current !== p.revision || (chosen !== null && initialAccount.current !== p.account)
  const { v, change, notice, comparison, sources } = useTrade(() => ({
    values: { at: local(p.at), end: local(p.end), place: p.place, items: p.items, price: p.price, deposit: p.deposit },
    sources: { at: 'original', end: 'original', deposit: 'original' },
  }))
  const input = tradeInput(v, change, sources)
  function propose(e) {
    e.preventDefault()
    if (pending || stale) return
    const issue = scheduleIssue(v, false)
    if (issue) {
      e.currentTarget.elements[issue.startsWith('반납') ? 'end' : 'at'].focus()
      return say(issue)
    }
    run('terms', {
      ...v, revision: revision.current, ...(p.host !== u && { account }),
      price: +v.price, deposit: +v.deposit, at: Date.parse(v.at), end: Date.parse(v.end),
    })
  }
  return (
    <form className="stack trade-form" onSubmit={propose}>
      <h2>대여 조건 제안</h2>
      {aiReady() && page === 'chat' && <AiTerms apply={fields => change(fields, 'ai')} onBusy={wait} />}
      {notice}
      {comparison}
      {input('place', '장소')}
      {input('items', '구성품', 'text', { maxLength: 250 })}
      <RentalFields v={v} change={change} sources={sources} terms />
      {p.host !== u && <BankPicker key={p.account} value={account} onChange={choose} />}
      {stale ? <>
        <small className="trade-warning" role="alert">거래 조건이 바뀌었어요. 최신 내용을 확인하고 다시 제안해 주세요.</small>
        <Btn onClick={() => show(null)}>닫고 거래 확인하기</Btn>
      </> : <Btn type="submit" disabled={pending}>제안하고 내 동의 확정</Btn>}
    </form>
  )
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
    [image, set] = use(''),
    [avatar, setAvatar] = use(),
    [readingPhoto, setReadingPhoto] = use(false)
  effect(() => {
    dialog.current.showModal()
    return () => dialog.current?.close()
  }, [])
  async function submit(e) {
    e.preventDefault()
    if (p && revision.current !== p.revision) {
      show(null)
      return say('거래가 변경됐어요. 조건을 다시 확인해 주세요.')
    }
    if (t.submit) return t.submit()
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
      { ...data, target: t.target, rid: t.rid, image },
      t.action === 'report' ? '신고를 접수했어요.' : '처리했어요.',
    )
    if (ok && t.action === 'delete') go('rent')
  }
  return (
    <dialog
      ref={dialog}
      className={t.action === 'deadline' ? 'deadline-sheet' : undefined}
      aria-labelledby={t.action === 'deadline' ? 'deadline-heading' : undefined}
      onCancel={() => show(null)}
      onClick={(e) => {
        if (e.target === dialog.current) show(null)
      }}
    >
      <div className="sheet">
        {toast && (
          <div role="status" className="toast">
            {toast}
          </div>
        )}
        <Icon n="X" label="닫기" onClick={() => show(null)} />
        {t === 'create' ? (
          <>
            <h2>어떤 글을 쓸까요?</h2>
            {[
              ['Pizza', '반띵 파티 만들기', 'food'],
              ['Package', '필요한 물건 구하기', 'rent'],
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
        ) : (
          <form className="stack" onSubmit={submit}>
            <h2>{t.title}</h2>
            {t.action === 'name' && (
              <>
                {me.verified && (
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
                    <small>프로필 사진과 닉네임은 ERICA 인증 회원에게 보여요.</small>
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
            <Btn type="submit" disabled={readingPhoto}>{t.action === 'name' ? '저장' : '확인'}</Btn>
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
      {avatar ? '사진 변경' : reading ? '주문 내역을 읽고 있어요…' : onReceipt ? (aiReady() ? '주문 사진으로 AI 자동 입력' : '주문 사진으로 채우기') : '주문 화면 첨부'}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={reading || disabled} onChange={load}
        aria-describedby={onReceipt && aiReady() ? 'receipt-notice' : undefined} />
    </label>
  )
}
const deadlineSteps = [10, 20, 30, 60]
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
function Editor() {
  const { p, u, pid, page, act, say, me, posts } = useApp(),
    revision = ref(p?.revision),
    edit = page === 'edit',
    kind = edit ? p.kind : pid,
    food = kind === 'food',
    key = 'draft-' + u + '-' + pid
  const { v, sources, change, notice } = useTrade(() => {
    const initial = edit
      ? {
          title: p.title, category: p.category, items: p.items, body: p.body,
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
  effect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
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
      if (!result) {
        const { recognizeReceipt } = await import('./receipt.js?v=cart1')
        result = await recognizeReceipt(file)
      }
      if (!active.current) return
      const keys = ['items','subtotal','delivery','discount','total'].filter(k => result[k] != null)
      if (!keys.length) return warnPhoto('메뉴와 최종 금액이 보이도록 주문 화면을 잘라 다시 올려 주세요.')
      const used = change(Object.fromEntries(keys.map(k => [k, result[k]])), 'photo')
      if (!used.length) return say('직접 입력한 값은 그대로 유지했어요.')
      say(fallback ? 'AI 인식에 실패해 기기에서 읽었어요. 금액을 확인해 주세요.' : '빈칸은 직접 입력해 주세요.')
    } catch {
      if (active.current) warnPhoto('사진을 읽지 못했어요. 다른 사진을 선택하거나 아래에 직접 입력해 주세요.')
    } finally {
      wait(false)
    }
  }
  async function submit(e) {
    e.preventDefault()
    if (reading || writing || photo) return
    function invalid(selector, message) {
      previewSet(false)
      requestAnimationFrame(() => document.querySelector('.trade-form ' + selector)?.focus())
      say(message)
    }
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
      key: v.key, title, category, items: v.items, place: v.place, kind, body: v.body || '',
      pid, revision: revision.current, at: Date.parse(v.at),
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
  if (!me.verified) return <Empty title="ERICA 인증 후 작성할 수 있어요" />
  return (
    <form className="stack narrow trade-form" onSubmit={submit}>
      {preview ? (
        <>
          <h2>{title}</h2>
          <Details
            data={{
              카테고리: category,
              장소: v.place,
              ...(food ? foodSchedule(Date.parse(v.at)) : { 일정: date(Date.parse(v.at)) + ' ~ ' + date(Date.parse(v.end)) }),
              내용: v.items,
              ...(food ? {
                인원: v.cap + '명',
                총액: money(bill.total),
                '1인 부담': money(bill.share),
                ...(bill.remainder > 0 && { '파티장 부담': money(bill.share + bill.remainder) }),
                계좌: v.account,
              } : { 대여료: money(v.price), 보증금: money(v.deposit), '처음 보낼 금액': money(+v.price + +v.deposit) }),
            }}
          />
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
              미리보기에서 확인한 영역만 OpenAI로 보내요. 주소·연락처·결제 정보는 잘라내 주세요.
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
          </div>
          {food ? (
            <>
              <SplitFields v={v} change={change} bill={bill} sources={sources} />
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
                  {sources.body === 'ai' && <span className="input-source">AI</span>}
                  <textarea value={v.body || ''} maxLength="700" rows={2}
                    placeholder="함께 거래할 분에게 알려주세요."
                    onChange={(e) => change({ body: e.target.value })} />
                </label>
              </div>
            </ExtraFields>
          </div>
        </>
      )}
      <Btn type="submit" disabled={reading || writing}>
        {preview ? (edit ? '수정 완료' : '등록하기') : '내용 확인'}
      </Btn>
    </form>
  )
}
function Avatar({ user }) {
  return (
    <span className="avatar" aria-hidden="true">
      {user.avatar ? <img src={user.avatar} alt="" /> : Array.from(user.name)[0]}
    </span>
  )
}
function Activity() {
  const { me, u, posts, users } = useApp()
  const [selected, set] = useScreenValue('activity','now')
  const related = posts.filter(p => !p.deleted && (p.members.includes(u) || p.offers.includes(u)))
  const due = priorityDeals(related,u)
  const reviews = related.filter(p => reviewDue(p,u))
  const tab = (selected === 'review' && !reviews.length) || (selected === 'due' && !due.length) ? 'now' : selected
  const group = p => p.stage === 'done' && p.members.includes(u) ? 'done'
    : p.stage === 'cancel' || (!p.members.includes(u) && p.stage !== 'open') ? 'closed' : 'now'
  const list = tab === 'review' ? reviews : tab === 'due' ? due : related.filter(p => group(p) === tab)
  if (tab === 'now') list.sort((a,b) => Number(nextStep(b,u).mine) - Number(nextStep(a,u).mine))
  return (
    <div className="narrow">
      <button className="profile" onClick={() => go('profile')}>
        <Avatar user={me} />
        <div>
          <h3>{me.name}</h3>
          <small>
            {me.verified ? 'ERICA 인증 완료' : 'ERICA 확인 대기'} · 매너 {users[u].score || '평가 전'}
          </small>
        </div>
        <I n="ChevronRight" />
      </button>
      <button className="line" onClick={() => go('likes')}>
        <I n="Heart" />
        찜한 글 {me.likes.length}
        <I n="ChevronRight" />
      </button>
      {due.length > 0 && <button className="task-summary" aria-pressed={tab === 'due'} onClick={() => set(tab === 'due' ? 'now' : 'due')}>
        <I n="CircleCheck" s={19}/> 지금 확인할 거래 <b>{due.length}건</b><I n="ChevronRight" s={17}/>
      </button>}
      {reviews.length > 0 && <button className="task-summary" aria-pressed={tab === 'review'} onClick={() => set(tab === 'review' ? 'now' : 'review')}>
        <I n="Star" s={19}/> 작성할 후기 <b>{reviews.reduce((n,p) => n + reviewDue(p,u),0)}건</b><I n="ChevronRight" s={17}/>
      </button>}
      <Tabs choices={{ now: '진행 중', done: '완료', closed: '취소·종료' }} value={tab} set={set} />
      {list.map((x) => (
        <div key={x.id}>
          <Row
            x={x}
            hint={
              x.host === u
                ? x.kind === 'food'
                  ? '파티장'
                  : '요청자'
                : x.kind === 'food'
                  ? '파티원'
                  : x.members.includes(u)
                    ? '물건 소유자'
                    : '대여 문의'
            }
          />
          {(tab === 'now' || tab === 'due') && <button className={'activity-next' + (nextStep(x,u).mine ? ' next' : '')}
            onClick={() => go('detail/' + x.id)}>{nextStep(x,u).text}<I n="ChevronRight" s={16}/></button>}
          {reviewDue(x,u) > 0 && <button className="activity-next next" onClick={() => go('detail/' + x.id + '/review')}>
            후기 작성하기 · {reviewDue(x,u)}명<I n="ChevronRight" s={16}/></button>}
          <ActivityChat post={x} />
        </div>
      ))}
      {!list.length && <Empty title={{now:'진행 중인 거래가 없어요', done:'완료한 거래가 없어요', closed:'취소하거나 종료한 거래가 없어요', review:'남은 후기가 없어요'}[tab]}>
        <button className="accent reset-search" onClick={() => tab === 'now' ? go('home') : set('now')}>
          {tab === 'now' ? '모집 중인 글 보기' : '진행 중인 거래 보기'}
        </button>
      </Empty>}
    </div>
  )
}
// Show Korean syllables in the same order as typing their initial, vowel and final.
function LoginTitle({ text, delay }) {
  const [shown, display] = use('')
  effect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      display(text)
      return
    }
    const frames = []
    let prefix = ''
    for (const char of text) {
      const offset = char.charCodeAt(0) - 0xac00
      if (offset >= 0 && offset <= 0xd7a3 - 0xac00) {
        frames.push(prefix + 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(offset / 588)])
        if (offset % 28) frames.push(prefix + String.fromCharCode(0xac00 + offset - offset % 28))
      }
      prefix += char
      frames.push(prefix)
    }
    let index = 0
    function type() {
      display(frames[index++])
      if (index < frames.length) timer = setTimeout(type, 26)
    }
    let timer = setTimeout(type, delay)
    return () => clearTimeout(timer)
  }, [text, delay])
  return (
    <h1 className="login-title" aria-label={text} aria-live="polite">
      <span aria-hidden="true">{shown}</span>
      {shown && <span aria-hidden="true" className={'login-caret' + (shown === text ? ' done' : '')} />}
    </h1>
  )
}

function WritingPolicyLink() {
  const dialog = ref()
  return <>
    <button type="button" className="policy-link" aria-haspopup="dialog"
      onClick={() => dialog.current.showModal()}>AI 기능 및 글쓰기 이용약관</button>
    <dialog ref={dialog} aria-label="AI 기능 및 글쓰기 이용약관" onCancel={e => e.stopPropagation()}>
      <div className="sheet stack writing-policy">
        <Icon n="X" label="약관 닫기" onClick={() => dialog.current.close()} />
        <h2>AI 기능 및 글쓰기 이용약관</h2>
        <div>
          <h3>작성 내용 임시 저장</h3>
          <p>계좌와 첨부 사진을 제외한 작성 내용은 이 브라우저에 임시 저장돼요. 글을 등록하거나 수정을 완료하면 임시 저장본을 지워요.</p>
        </div>
        <div>
          <h3>AI 초안 작성</h3>
          <p>‘입력칸에 채우기’를 누르면 초안 요청 문장을 OpenAI에 보내요. 계좌번호나 연락처 등 개인정보는 적지 마세요.</p>
        </div>
        <div>
          <h3>물품 사진 매칭과 채팅</h3>
          <p>사진 매칭은 선택한 물품 사진을, 번역은 선택한 메시지를 OpenAI에 보내요. 사진은 물건만 나오게 잘라 주세요.</p>
          <p>채팅에서 거래 조건을 채우면 최근 대화 최대 12개를 OpenAI에 보내요. 상대방의 동의를 먼저 받고, 제안 전에 내용을 확인해 주세요.</p>
        </div>
        <div>
          <h3>주문 사진 AI 인식</h3>
          <p>반띵 글에서 주문 사진을 선택하면 OpenAI로 보내 메뉴와 금액을 읽어요. 주소, 연락처, 결제 정보는 미리 가려 주세요.</p>
          <p>AI 인식에 실패하면 기기에서 다시 읽어요. 사진을 보내지 않고 직접 입력해도 돼요.</p>
        </div>
        <Btn onClick={() => dialog.current.close()}>닫기</Btn>
      </div>
    </dialog>
  </>
}

function WritingIntro({ close }) {
  const dialog = ref()
  effect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={dialog} aria-label="회원가입" onCancel={close}>
      <div className="sheet stack writing-policy">
        <Icon n="X" label="닫기" onClick={close} />
        <h2>회원가입</h2>
        <div>
          <WritingPolicyLink />
          <p>초안 작성, 사진 인식, 번역과 거래 조건 정리에 사용하는 정보를 확인할 수 있어요.</p>
        </div>
        <Btn onClick={close}>시작하기</Btn>
      </div>
    </dialog>
  )
}

function Login() {
  const { demo, act, say, otp, link, loginError, loginNotice, clearNotice } = useApp()
  const [email, setEmail] = use(''),
    [code, setCode] = use(''),
    [sent, save] = use(null),
    [busy, wait] = use(false),
    [seconds, countdown] = use(0)
  const form = ref(null), notice = ref(null)
  const web = Boolean(window.ericaWeb)
  const emailLink = web && !otp
  const verifying = !emailLink && Boolean(sent)
  const expired = verifying && seconds === 0
  const cooldown = Math.max(0, seconds - 150)
  const title = verifying ? '인증번호를 입력해 주세요'
    : link ? '이메일 주소를 확인해 주세요'
    : sent ? '메일함을 확인해 주세요'
    : '학교 이메일을 입력해 주세요'
  const ready = email.trim() && (!verifying || code.length === 6 || expired)
  const action = link ? '인증 완료'
    : emailLink ? (sent ? '링크 다시 받기' : '로그인 링크 받기')
    : expired ? '인증 코드 다시 받기'
    : verifying ? '인증하기' : '인증 코드 받기'

  effect(() => {
    const viewport = window.visualViewport
    if (!web || !viewport) return
    const fit = () => {
      if (viewport.scale === 1) form.current.style.height = viewport.height + 'px'
    }
    fit()
    viewport.addEventListener('resize', fit)
    return () => viewport.removeEventListener('resize', fit)
  }, [web])

  effect(() => {
    if (loginNotice || loginError) notice.current?.scrollIntoView({ block: 'nearest' })
  }, [loginNotice, loginError])

  effect(() => {
    if (!verifying) return
    const tick = () => countdown(Math.max(0, Math.ceil((sent.deadline - Date.now()) / 1000)))
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [sent, verifying])

  async function send() {
    if (busy) return
    clearNotice?.()
    wait(true)
    const result = await act('code', { email })
    wait(false)
    if (!result) return
    const remaining = result.remaining ?? 180000
    countdown(Math.ceil(remaining / 1000))
    save({ ...result, deadline: Date.now() + remaining })
    setCode('')
    if (!web) say(demo ? '데모용 코드를 만들었어요.' : '인증 메일을 보냈어요.')
  }
  async function submit(e) {
    e.preventDefault()
    if (busy || !ready) return
    if (!link && (!verifying || expired)) return send()
    clearNotice?.()
    wait(true)
    const result = await act('login', link ? { email } : { email, code, id: sent.id })
    if (result?.me && !web) go('home')
    wait(false)
  }

  return (
    <form ref={form} className={web ? 'login-form' : 'narrow stack'} onSubmit={submit}>
      <div className={web ? 'login-body' : 'stack'}>
        {web ? (
          <>
            <div className="brand"><img src="./mark.svg" alt="" /><span>에리카쉐어</span></div>
            <LoginTitle key={title} text={title} delay={sent ? 80 : 460} />
          </>
        ) : <h2>{title}</h2>}
        <label className="login-field">
          <input
            type="email"
            maxLength={78}
            placeholder="id@hanyang.ac.kr"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint={link ? 'go' : 'next'}
            required
            readOnly={busy}
            value={email}
            onChange={(e) => {
              clearNotice?.()
              setEmail(e.target.value)
              save(null)
              setCode('')
            }}
          />
          <span>한양대 이메일</span>
          {web && <I n="Mail" s={21} />}
        </label>
        {!busy && !sent && /^[a-z0-9._+-]{1,64}@?$/i.test(email) && (
          <button type="button" className="accent school-address" onClick={() => {
            clearNotice?.()
            setEmail(email.replace(/@$/, '') + '@hanyang.ac.kr')
          }}>@hanyang.ac.kr 붙이기</button>
        )}
        {verifying && (
          <div className="login-code" key={sent.id || sent.deadline}>
            <label className="login-field">
              <input
                autoFocus
                autoComplete="one-time-code"
                inputMode="numeric"
                enterKeyHint="go"
                pattern="[0-9]{6}"
                placeholder="숫자 6자리"
                required={!expired}
                disabled={expired}
                readOnly={busy}
                value={code}
                onChange={(e) => {
                  clearNotice?.()
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
              />
              <span>인증번호</span>
              <time role="timer" aria-label="남은 시간">
                {expired ? '만료' : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}
              </time>
            </label>
            {sent.hint && <p>데모 코드 {sent.hint}</p>}
            {expired ? (
              <p className="login-help" role="status">인증 시간이 지났어요. 새 코드를 받아 주세요.</p>
            ) : (
              <div className="login-resend">
                <span>메일이 오지 않았나요?</span>
                <button type="button" onClick={send} disabled={busy || cooldown > 0}>
                  {cooldown ? cooldown + '초 후 다시 받기' : '다시 받기'}
                </button>
              </div>
            )}
          </div>
        )}
        {emailLink && (
          <p className="login-help">
            {link ? '로그인 링크를 요청했던 학교 이메일을 입력해 주세요.'
              : sent ? '메일 속 로그인 링크를 열어 인증을 완료하세요.'
              : '학교 메일로 로그인 링크를 보내요.'}
          </p>
        )}
        {(loginNotice || loginError) && (
          <p className="login-error" ref={notice} role="alert">{loginNotice || loginError}</p>
        )}
        {link && <a href="./">처음부터 다시 인증하기</a>}
      </div>
      <div className={web ? 'login-actions' : 'stack'}>
        {web && !sent && !link && <p><I n="ShieldCheck" s={16} /> 처음 인증하면 자동으로 가입돼요.</p>}
        <Btn type="submit" disabled={busy || !ready}>
          {busy ? (verifying && !expired || link ? '확인 중…' : '보내는 중…') : action}
          {web && !busy && <I n="ArrowRight" s={20} />}
        </Btn>
        {demo && (
          <Btn kind="sub" onClick={async () => {
            if (await act('demo', { user: '1' })) go('home')
          }}>
            데모로 둘러보기
          </Btn>
        )}
      </div>
    </form>
  )
}
function ProfileItem({ icon, children, onClick }) {
  return (
    <button className="account-item" onClick={onClick}>
      <span><I n={icon} s={18} /></span>
      {children}
      <I n="ChevronRight" s={18} />
    </button>
  )
}
function Profile() {
  const { u, pid, page, users, posts, postsDenied } = useApp()
  const id = pid || u
  const user = Object.hasOwn(users, id) && users[id]
  if (!user || (id !== u && !user.verified)) return <Empty title="프로필을 찾을 수 없어요" />
  const visible = posts.filter((p) => !p.deleted)
  const completed = visible.filter((p) => p.stage === 'done' && p.members.includes(id))
  const reviews = completed.flatMap((p) => p.reviews.filter((r) => r.to === id).map((r) => ({ p, r })))
  const listings = visible.filter((p) => p.host === id)
  if (postsDenied && page !== 'profile') return <Empty title="거래 기록을 불러올 수 없어요" />
  if (page === 'listings') return (
    <div className="narrow">
      {listings.map((p) => <Row key={p.id} x={p} hint={p.kind === 'food' ? '반띵' : '대여'} />)}
      {!listings.length && <Empty title="작성한 모집 글이 없어요" icon="FileText" />}
    </div>
  )
  if (page === 'reviews') return (
    <div className="narrow stack">
      {reviews.map(({ p, r }) => (
        <article className="review" key={p.id + ':' + r.from}>
          <div className="flex">
            <b>{users[r.from]?.name || '거래 상대'}</b>
            <strong className="accent end">★ {r.stars}</strong>
          </div>
          <p>{r.text}</p>
          <small>{p.title}</small>
        </article>
      ))}
      {!reviews.length && <Empty title="아직 받은 후기가 없어요" icon="MessageSquare" />}
    </div>
  )
  return (
    <div className="narrow stack account">
      <div className="account-hero">
        <Avatar user={user} />
        <h2>{user.name}님</h2>
        <span className="flex"><I n="BadgeCheck" s={17} />ERICA 인증 완료</span>
      </div>
      {!postsDenied && (
        <>
          <dl className="profile-stats">
            <div><dt>거래 완료</dt><dd>{completed.length}건</dd></div>
            <div><dt>매너 점수</dt><dd className="accent">{user.score ? '★ ' + user.score : '평가 전'}</dd></div>
            <div><dt>받은 후기</dt><dd>{reviews.length}개</dd></div>
          </dl>
          <section aria-label="거래 활동">
            <ProfileItem icon="MessageSquare" onClick={() => go('reviews/' + id)}>받은 거래 후기</ProfileItem>
            <ProfileItem icon="FileText" onClick={() => go('listings/' + id)}>작성한 모집 글</ProfileItem>
          </section>
        </>
      )}
      {id === u && <BankMenuItem />}
    </div>
  )
}
function AccountInfo() {
  const { me } = useApp()
  return (
    <div className="narrow panel">
      <Details data={{ 닉네임: me.name, '학교 이메일': me.email, '소속 인증': me.verified ? 'ERICA 인증 완료' : '확인 대기' }} />
    </div>
  )
}
function Blocked() {
  const { me, users, act } = useApp()
  return (
    <div className="narrow">
      {!me.blocked.length && <Empty title="차단한 사용자가 없어요" icon="UserRound" />}
      {me.blocked.map((k) => (
        <div className="line" key={k}>
          {users[k]?.name || '알 수 없는 사용자'}
          <button className="accent" onClick={() => act('block', { target: k }, '차단을 해제했어요.')}>
            차단 해제
          </button>
        </div>
      ))}
    </div>
  )
}
function Settings() {
  const { me, u, users, act, show, demo, admin, backend, say } = useApp()
  const [badge, setBadge] = use(() => badgeEnabled(u))
  function toggleBadge() {
    try {
      localStorage.setItem('erica.badge.' + u, badge ? 'off' : 'on')
      setBadge(!badge)
    } catch {
      say('이 기기에서 알림 설정을 저장할 수 없어요.')
    }
  }
  const dark = React.useSyncExternalStore(ericaTheme.subscribe, ericaTheme.current) === 'dark'
  const nextTheme = dark ? '라이트 모드' : '다크 모드'
  return (
    <div className="narrow stack account">
      {!me.verified && (
        <div className="account-hero">
          <Avatar user={me} />
          <h2>{me.name}님</h2>
          <span className="flex"><I n="Clock" s={17} />운영자 소속 확인 대기</span>
          <small>{me.email}</small>
          <p className="muted">이메일 인증이 끝났어요. 운영자가 ERICA 소속을 확인하면 서비스를 이용할 수 있어요.</p>
        </div>
      )}
      <section aria-label="내 계정">
        <h3>내 계정</h3>
        {me.verified ? (
          <>
            <ProfileItem icon="UserRound" onClick={() => go('account')}>계정 정보</ProfileItem>
            <BankMenuItem />
            <ProfileItem icon="Ban" onClick={() => go('blocked')}>차단 사용자 관리</ProfileItem>
            <ProfileItem icon="Flag" onClick={() => go('reports')}>내 신고 내역</ProfileItem>
          </>
        ) : (
          <ProfileItem icon="Pencil" onClick={() => show({ action: 'name', title: '닉네임 변경' })}>
            닉네임 변경
          </ProfileItem>
        )}
      </section>
      {me.verified && (
        <section aria-label="앱 설정">
          <h3>앱 설정</h3>
          <button className="account-item" role="switch" aria-checked={badge} onClick={toggleBadge}>
            <span><I n="Bell" s={18} /></span>
            새 알림 배지
            <i className="switch-track end" aria-hidden="true" />
          </button>
          <small className="badge-help">이 기기에서 새 알림과 읽지 않은 채팅 수를 표시해요.</small>
        </section>
      )}
      {admin && (
        <section aria-label="운영">
          <h3>운영</h3>
          <ProfileItem icon="ShieldCheck" onClick={() => go('admin')}>운영 관리</ProfileItem>
        </section>
      )}
      {demo && (
        <div className="panel stack">
          <b>
            {backend === 'firebase'
              ? 'Firebase'
              : backend === 'emulator'
                ? 'Firebase 에뮬레이터'
                : '로컬'}{' '}
            데모 · 사용자 전환
          </b>
          <small>실제 개인정보와 계좌를 입력하지 마세요. 시연용 사용자끼리 데이터를 공유해요.</small>
          <Tabs
            choices={Object.fromEntries(
              Object.entries(users)
                .filter(([k]) => k.length === 1)
                .map(([k, v]) => [k, v.name]),
            )}
            value={u}
            set={async (user) => {
              if (await act('demo', { user })) go('activity')
            }}
          />
        </div>
      )}
      <div className="account-actions">
        <Btn kind="sub" aria-label={nextTheme + '로 전환'} onClick={ericaTheme.toggle}>
          <I n={dark ? 'Sun' : 'Moon'} s={18} />
          {nextTheme}
        </Btn>
        <Btn kind="logout" onClick={async () => {
          if (await act('logout')) go('login')
        }}>
          로그아웃
        </Btn>
      </div>
    </div>
  )
}
function Alerts() {
  const { alerts, act, posts, chats } = useApp()
  effect(() => {
    act('seen')
  }, [alerts.length])
  return (
    <div className="narrow">
      {alerts.length === 0 && <Empty title="새 알림이 없어요" icon="Bell" />}
      {alerts.map((a) => {
        const x = posts.find((p) => p.id === a.pid)
          const chat = chats.find((c) => c.pid === a.pid && c.room === a.room)
        return (
            <button className="line" key={a.id} onClick={() => chat ? openChat(chat) : go(x ? 'detail/' + x.id : 'profile')}>
            <span>
              {a.text}
              <div className="meta">{date(a.at)}</div>
            </span>
            <I n="ChevronRight" />
          </button>
        )
      })}
    </div>
  )
}
function Reports() {
  const { reports, page, admin, users, act, show, posts, u } = useApp()
  const staff = admin && page === 'admin'
  return (
    <div className="narrow stack">
      {staff && (
        <>
          <h3>ERICA 소속 확인 대기</h3>
          {Object.entries(users)
            .filter(([, v]) => !v.verified)
            .map(([k, v]) => (
              <button
                className="line"
                key={k}
                onClick={() => act('verifyCampus', { target: k, allow: true })}
              >
                {v.name} {v.email} · 확인 후 승인
              </button>
            ))}
          <h3>접수된 신고</h3>
        </>
      )}
      {!reports.length && <Empty title="신고 내역이 없어요" />}
      {reports
        .filter((r) => staff || r.from === u)
        .map((r) => (
          <div className="panel stack" key={r.id}>
            <b>
              {posts.find((p) => p.id === r.pid)?.title} · {date(r.at)}
            </b>
            <p>{r.reason}</p>
            {r.result || '검토 대기'}
            {staff && !r.result && (
              <Btn
                onClick={() =>
                  show({ action: 'resolve', title: '신고 검토', rid: r.id, input: '검토 결과' })
                }
              >
                처리하기
              </Btn>
            )}
          </div>
        ))}
    </div>
  )
}
ReactDOM.createRoot(document.getElementById('root')).render(<App />)
