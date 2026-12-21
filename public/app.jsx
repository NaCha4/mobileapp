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
function DealLayout({ post, children }) {
  return (
    <div className="narrow stack deal-layout">
      {(post.kind === 'food' || customThumbnail(post.photo) || (post.npc && npcPhotos.has(post.title))) && (
        <div className="cover">
          <Picture x={post} />
        </div>
      )}
      <div className="stack deal-body">{children}</div>
    </div>
  )
}
function Detail() {
  const { p, u, users, guard, run, show, me, session, room } = useApp()
  const reviewers = ref()
  const [joining, setJoining] = use(false)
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
  const deal = currentTerms(p)
  const join = async () => {
    if (joining) return
    setJoining(true)
    const origin = location.hash
    try {
      const ok = await run('join', {}, food ? '파티에 참여했어요.' : '대여 의사를 전달했어요.')
      if (ok && location.hash === origin) chat(food ? '' : u)
    } finally {
      setJoining(false)
    }
  }
  return (
    <DealLayout post={p}>
      <div>
        <div className="flex">
          <strong className="accent" data-tone={statusTone(p)}>{status(p)}</strong>
          <span className="muted">
            {p.category}
            {open ? ' · ' + remain(p) : ''}
          </span>
        </div>
        <h2 className="big">{p.title}</h2>
        <div className="price">
          {food ? foodPrice(p,u,true) : priceLabel(p)+' '+money(deal.price)}
          {p.price !== deal.price && <small><s>기존 {money(p.price)}</s></small>}
          {food && (
            <span className="count">
              <I n="UsersRound" s={17} />
              {foodCount(p)}/{p.cap}명
            </span>
          )}
        </div>
      </div>
      {inside && !ended(p) && <Progress />}
      {food && !p.npc && (p.stage!=='pay' || !inside) && <SplitSummary p={p}/>}
      {!food && host && open && <MatchPanel item={p}/>}
      {p.stockId && <button className="line accent" onClick={()=>go('detail/'+p.stockId)}>
        등록된 물건 보기<I n="ChevronRight" s={18}/>
      </button>}
      {p.reason && <p>취소 사유 · {p.reason}</p>}
      <div className="deal-summary">
        <div><I n="Clock3" s={18}/><span>{food ? '모집 마감' : '대여 시작'}</span><b>{deadlineText(deal.at)}</b></div>
        {!food && <div><I n="CalendarClock" s={18}/><span>반납 예정</span><b>{deadlineText(deal.end)}</b></div>}
        <div><I n="MapPin" s={18}/><span>{food ? '수령 장소' : '거래 장소'}</span><b>{deal.place}</b></div>
      </div>
      <section className="deal-group">
        <h3>{food ? '주문 내역' : offered(p) ? '협의 중인 대여 조건' : '대여 조건'}</h3>
        <Details data={food ? {
          '주문 메뉴': p.items, ...(!p.npc && { '주문 예정': foodSchedule(p.at)['주문 예정'] }),
          '메뉴 합계': money(p.subtotal), 배달비: money(p.delivery),
          ...(p.discount > 0 && { 할인: '−' + money(p.discount) }),
          '예상 총액': money(p.subtotal + p.delivery - p.discount),
        } : {
          구성품: deal.items, 대여료: money(deal.price), 보증금: money(deal.deposit),
          '대여료와 보증금 합계': money(deal.price + deal.deposit),
        }} />
        {food && <small>메뉴 사진은 예시예요. 총액을 {p.cap}명이 나누고 잔액은 파티장이 부담해요.</small>}
      </section>
      <section className="deal-group">
        <h3>{food ? '파티장' : p.npcLender ? '물건 소유자' : '대여 요청자'}</h3>
        <div className="flex">
          <button className="flex member-link" onClick={() => go('profile/' + p.host)}>
            <Avatar user={role} />
            <span>
              <b>{role.name}</b>
              <span className="meta">
                {!p.npc && (role.guest ? '게스트 · ' : role.verified ? '한양대 이메일 인증 · ' : '미인증 · ')}{role.score ? '매너 ★ ' + role.score : '평가 전'}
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
        {food && <SideSummary sides={foodParts(p).sides} />}
        {foodParts(p).body && <p>{offered(p) && <b>처음 올린 글 · </b>}{foodParts(p).body}</p>}
      </section>
      {p.proof && (
        <details>
          <summary>주문 인증 보기</summary>
          <Proof pid={p.id} />
        </details>
      )}
      {!food && host && !p.booking && (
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
            .filter((k) => k !== u && (k !== p.host || (p.stage === 'done' && !p.reviews.some(r => r.from === u && r.to === k))))
            .map((k) => (
              <div className="line" key={k}>
                <button onClick={() => go('profile/' + k)}>{users[k].name}</button>
                {k !== p.host && <button className="muted" onClick={() => run('block', { target: k })}>
                  {me.blocked.includes(k) ? '차단 해제' : '차단'}
                </button>}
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
        {!p.npc && inside &&
          (host || !food) &&
          ['open', 'pay', 'order', 'delivery', 'terms', 'agree', 'handoff'].includes(p.stage) &&
          (!p.checks.length || p.stage === 'agree') && (
            <button onClick={() => show({ action: 'cancel', title: '거래 취소', input: '취소 사유' })}>
              거래 취소
            </button>
          )}
        {!p.npc && inside && food && !host && ['open', 'pay'].includes(p.stage) && !p.paid[u] && (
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
            disabled={!open || joining}
            aria-busy={joining}
            onClick={() =>
              guard(() => p.npc ? chat(food ? '' : u) :
                show({
                  title: food ? '반띵에 참여할까요?' : '대여를 제안할까요?',
                  text: p.title + ' · ' + (food && p.split ? (!p.split.amounts?'참여 후 전원 협의':
                    '내 부담금 '+money(p.split.amounts[p.members.length])+'에 동의합니다.') : money(p.price)),
                  submit: join,
                }),
              )
            }
          >
            {joining ? '채팅방 여는 중…' : open ? (p.npc ? '채팅하기' : food ? '파티 참여하기' : '빌려줄 수 있어요') : '모집이 끝났어요'}
          </Btn>
        ) : (
          <Btn onClick={() => go('activity')}>내 활동 보기</Btn>
        )}
      </div>
    </DealLayout>
  )
}
function NpcProgress({ sending = false }) {
  const { p, show, page, posts } = useApp()
  const [expanded, toggle] = use(false)
  const food = p.kind === 'food'
  const deal = currentTerms(p)
  const pending = p.stage === 'open'
  const canPropose = pending && !food && p.talked
  const stock = pending && p.npcLender && posts.find(x=>x.id===p.listingId)
  const conflict = stock && !slotFree(stock,deal.at,deal.end)
  const step = npcStep(p)
  const summary = food ? (p.mockBill ? '내 부담 '+money(p.mockBill.mine)+' · 파티장 '+money(p.mockBill.host) : '1인 ' + money(deal.price)) : '대여료 ' + money(deal.price) + ' · 보증금 ' + money(deal.deposit)
  const when = date(deal.at) + (food ? ' 마감' : ' ~ ' + date(deal.end))
  const confirm = () => show({ action:step.action, title:pending ? '이 조건으로 거래할까요?' : step.text,
    text: deal.items + ' · ' + summary + ' · ' + when + ' · ' + deal.place +
      (pending && !p.npcLender ? ' / 수락 즉시 다른 문의는 마감돼요.' : '') })
  const cancel = <Btn disabled={sending} kind="sub" onClick={() => show({ action:'cancel', title:'거래를 취소할까요?' })}>거래 취소</Btn>
  const cancelBooking = p.npcLender && (pending || p.stage === 'handoff')
  const propose = canPropose && <Btn disabled={sending} kind="sub" onClick={() => show('terms')}>조건 제안</Btn>
  const action = !conflict && step.action && <Btn disabled={sending} onClick={confirm}>{step.text}</Btn>
  const changed = !food && (p.price !== deal.price || p.deposit !== deal.deposit)
  const terms = <>
    <b>{offered(p) ? '협의 중' : pending ? '모집 조건' : '확정 조건'} · {summary}</b>
    {changed && <small>기존 대여료 {money(p.price)} · 보증금 {money(p.deposit)}</small>}
    <small>{when} · {deal.place}</small>
  </>
  if (page === 'chat') return <div className="npc-chat">
    <div className="npc-bar">
      <button className="flex" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
        <span>{expanded ? '접기' : conflict ? '다른 시간 선택' : !pending ? '거래 진행' : offered(p) && !food ? '보증금 ' + money(deal.deposit) : '거래 조건'}</span>
        <I n={expanded ? 'ChevronUp' : 'ChevronDown'} s={16}/>
      </button>
      {action || propose || <small>대화로 조건을 정해 보세요</small>}
    </div>
    {expanded && <div className="npc-progress">
      {terms}
      <small>{deal.items}</small>
      {!pending && <DealSteps post={p}/>}
      {offered(p) && !conflict && propose}
      {cancelBooking && cancel}
    </div>}
  </div>
  return <section className="npc-progress">
    {conflict && <small role="alert">이미 예약된 시간이에요. 조건 제안에서 다른 시간을 선택해 주세요.</small>}
    {offered(p) && terms}
    {pending && !p.suggestion && <small>채팅으로 조건을 합의한 뒤 수락하면 모집이 마감돼요.</small>}
    <div className="npc-actions">
      {propose}
      {action}
      {page === 'detail' && (cancelBooking || ['handoff','pickup'].includes(p.stage)) && cancel}
    </div>
  </section>
}
function Progress() {
  const { p, u, users, show, run, say } = useApp(),
    food = p.kind === 'food',
    host = p.host === u,
    payer = food ? !host : host,
    amount = food ? Bill.due(p,u) : p.price + p.deposit,
    checked = p.checks.includes(u)
  if (p.npc) return <NpcProgress />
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
          <small>조건에 양쪽이 동의하면 예약돼요. 대여료나 보증금이 있으면 소유자가 계좌를 선택해 주세요.</small>
        </>
      )}
      {p.stage === 'agree' && (
        <>
          {terms}
          {checked
            ? '상대방의 동의를 기다리고 있어요.'
            : host || p.account || !amount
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
      {food && p.stage==='pay' && <SplitSummary p={p} controls/>}
      {p.stage === 'pay' && amount!=null && (
        <>
          {p.at < Date.now() && (
            <b className="red">예정 시간이 지났어요. 상대방과 진행 여부를 확인하세요.</b>
          )}
          <div className="flex">
            {(!payer || amount>0) && <b>{p.account}</b>}
            {(!payer || amount>0) && <button type="button" className="end accent copy-account" onClick={() => copyBank(p.account, say)}>계좌 복사</button>}
          </div>
          <p>{food && !payer ? '참여자별 금액을 확인해 주세요.' : food && amount===0 ? '보낼 금액이 없어요. 아래에서 0원 부담을 확인해 주세요.' : money(amount)+' · '+(payer ? '앱 밖에서 직접 송금해 주세요. 송금 표시만으로 돈이 이체되지 않아요.' : '입금 내역을 실제 계좌에서 확인한 뒤 처리해 주세요.')}</p>
          {payer
            ? p.paid[u]
              ? p.paid[u] === 'ok'
                ? '입금 확인 완료'
                : '상대방의 입금 확인 대기 중'
              : action('sent', food && !amount ? '0원 부담 확인' : '송금 완료 표시', { amount, splitSeq:p.split?.seq })
            : (food ? p.members.slice(1) : [p.host]).map((k) => (
                <div key={k}>
                  <b>{users[k].name}</b> · {food && money(Bill.due(p,k))+' · '}
                  {p.paid[k] === 'sent' ? (
                    <div className="flex">
                      {action('received', food && Bill.due(p,k)===0?'0원 확인':'입금 확인', {
                        target: k,
                        text: food && !Bill.due(p,k) ? '송금 없이 진행할까요?' : money(food ? Bill.due(p,k) : amount) + ' 입금을 실제 계좌에서 확인했나요?',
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
              text: food && host ? Object.keys(p.paid).map(id=>users[id].name+' '+money(Bill.due(p,id))).join(' · ')+' / 합계 입력' : '실제 환불액을 확인하세요.',
            }))}
    </div>
  )
}
function Terms() {
  const { p, u, run, me, page, say, show, posts, session } = useApp(),
    inventory = posts.filter(x=>x.lend && x.host===u && !x.deleted && !x.paused && left(x)>0),
    [stockId, selectItem] = use(p.stockId || inventory.find(x=>x.id===session.screens.get('link/'+p.id))?.id || ''),
    [chosen, choose] = use(null),
    [pending, wait] = use(false),
    revision = ref(p.revision),
    initialAccount = ref(p.account)
  const account = p.npc ? '' : chosen ?? (p.account || primaryBank(me))
  const proposed = currentTerms(p)
  const stale = revision.current !== p.revision || (chosen !== null && initialAccount.current !== p.account)
  const { v:values, change, notice, comparison, sources } = useTrade(() => ({
    values: { at: local(proposed.at), end: local(proposed.end), place: proposed.place, items: proposed.items, price: proposed.price, deposit: proposed.deposit },
    sources: { at: 'original', end: 'original', deposit: 'original' },
  }))
  const start = Date.parse(values.at), end = Date.parse(values.end)
  const stock = p.npcLender && posts.find(x=>x.id===p.listingId)
  const unavailable = p.npcLender && (!stock || !slotFree(stock,start,end))
  const v = p.npcLender ? {...values,price:rentalCost(p,start,end)} : values
  const input = tradeInput(v, change, sources)
  function propose(e) {
    e.preventDefault()
    if (pending || stale || unavailable) return
    const issue = scheduleIssue(v, false)
    if (issue) {
      e.currentTarget.elements[issue.startsWith('반납') ? 'end' : 'at'].focus()
      return say(issue)
    }
    run('terms', {
      ...v, revision: revision.current, ...(!p.npc && p.host !== u && { account, stockId }),
      price: +v.price, deposit: +v.deposit, at: Date.parse(v.at), end: Date.parse(v.end),
    })
  }
  return (
    <form className="stack trade-form" onSubmit={propose}>
      <h2>대여 조건 제안</h2>
      {p.npc && <small>제안 후 채팅에서 수락해야 확정돼요.</small>}
      {!p.npc && aiReady() && page === 'chat' && <AiTerms apply={fields => change(fields, 'ai')} onBusy={wait} />}
      {notice}
      {comparison}
      {!p.npc && p.host !== u && !p.stockId && inventory.length > 0 &&
        <Dropdown label="내 물건과 예약 연결" value={stockId} onChange={selectItem}
          options={[['','등록하지 않은 물건'], ...inventory.map(x=>[x.id,x.title])]}/>}
      {input('place', '장소')}
      {input('items', '구성품', 'text', { maxLength: 250, readOnly:!!p.npcLender })}
      {stock && <div className="stock-slots">
        <b>대여 가능 기한 · {date(stock.at)}까지</b>
        {stock.slots.map(x=><small key={x.id}>예약됨 · {date(x.at)} ~ {date(x.end)}</small>)}
      </div>}
      <RentalFields v={v} change={change} sources={sources} terms />
      {unavailable && <small className="trade-warning" role="alert">예약이 겹치거나 대여 기간을 벗어났어요. 다른 시간을 선택해 주세요.</small>}
      {!p.npc && p.host !== u && +v.price + +v.deposit > 0 && <BankPicker key={p.account} value={account} onChange={choose} />}
      {stale ? <>
        <small className="trade-warning" role="alert">거래 조건이 바뀌었어요. 최신 내용을 확인하고 다시 제안해 주세요.</small>
        <Btn onClick={() => show(null)}>닫고 거래 확인하기</Btn>
      </> : <Btn type="submit" disabled={pending || unavailable}>{p.npc ? '조건 보내기' : '제안하고 내 동의 확정'}</Btn>}
    </form>
  )
}

function SplitDialog({p,close}) {
  const {u,users,run}=useApp()
  const dialog=ref()
  const s=p.split
  const total=Bill.total(p)
  const [values,set]=use(()=>p.mockBill ? [p.mockBill.host,p.mockBill.mine,...Array(p.cap-2).fill(p.price)] : s?.pending?.amounts || s?.amounts || Bill.even(total,p.cap))
  const [reason,write]=use('')
  const [busy,wait]=use(false)
  const labels=values.map((_,i)=>p.npc ? (i===1?'나':i===0?p.npcName:'동행 '+(i-1)) :
    (users[p.members[i]]?.name||seatName(i))+(p.members[i]===u?' (나)':''))
  effect(()=>{dialog.current.showModal()},[])
  async function send(e) {
    e.preventDefault()
    if (busy || !Bill.valid(values,p.cap,total)) return
    wait(true)
    try {
      const result=p.npc ? await run('chat',{room:'',text:Bill.npcRequest(values[1],reason)}) :
        await run('proposeSplit',{amounts:values,reason,seq:s.seq,epoch:s.epoch})
      if (result) close()
    } finally {wait(false)}
  }
  return <dialog className="share-dialog" ref={dialog} onCancel={close} aria-label="정산 금액 조정">
    <form className="share-box" onSubmit={send}>
      <div className="flex"><h3>정산 금액 조정</h3><button className="end" type="button" onClick={close}>닫기</button></div>
      <b>총 {money(total)} · {p.cap}명</b>
      {p.npc ? <>
        <small>모의 정산이에요. 내 부담금을 바꾸면 파티장이 차액을 맡아요. 다른 동행의 금액은 유지돼요.</small>
        <ShareInputs labels={labels.slice(0,2)} total={p.price*2} values={values.slice(0,2)}
          onChange={pair=>set([...pair,...values.slice(2)])}/>
        {labels.slice(2).map((label,i)=><small key={i}>{label} · {money(values[i+2])}</small>)}
      </> : <>
        <small>파티장 또는 마지막 자리의 금액이 자동으로 조정돼요. 전원이 동의하면 적용돼요.</small>
        <ShareInputs labels={labels} total={total} values={values} onChange={set}/>
      </>}
      <input aria-label="조정 사유" placeholder="조정 사유 (선택)" maxLength={80} value={reason} onChange={e=>write(e.target.value)}/>
      <button type="submit" disabled={busy||!Bill.valid(values,p.cap,total)}>{busy?'제안 중…':'정산 제안 보내기'}</button>
    </form>
  </dialog>
}
function SplitSummary({p,controls=false,compact=false}) {
  const {users,u,run}=useApp()
  const [editing,edit]=use(false)
  const s=p.split
  if(!s && !p.npc) return null
  const proposal=s?.pending
  const adjustable=controls && !s?.locked && (p.npc ? p.stage==='open' : s.epoch && p.stage==='pay')
  const vote=action=>run(action,{seq:s.seq,epoch:s.epoch})
  if(compact && !adjustable) return null
  return <section className="share-box">
    <div className="flex">
      <b>{p.npc?'모의 정산':proposal?'정산 변경 제안':s.amounts?s.mode==='even'?'균등 분할':'개별 부담금':'협의 후 결정'}</b>
      {Boolean(adjustable) && <button type="button" className="end" onClick={()=>edit(true)}>
        {proposal?'다시 제안':'정산 금액 조정'}</button>}
    </div>
    {p.npc && p.mockBill && <><strong>{p.mockBill.counter?'다시 제안한 금액':'제안 금액'} · 내 부담 {money(p.mockBill.mine)} / 파티장 {money(p.mockBill.host)}</strong>
      <small>모의 정산은 거래를 수락할 때 확정돼요. 실제 송금은 없어요.</small>
      {!p.suggestion && <button onClick={()=>run('chat',{room:'',text:'이 조건으로 거래하고 싶어요.'})}>이 조건으로 거래 요청</button>}</>}
    {(!compact || proposal) && !p.npc && (proposal?.amounts || s.amounts)?.map((amount,i)=>
      <div key={i} className="flex"><span>{users[p.members[i]]?.name || seatName(i)}{p.members[i]===u?' (나)':''}</span>
        <span className="end">{proposal && s.amounts && <del>{money(s.amounts[i])}</del>} <b>{money(amount)}</b></span></div>)}
    {s?.locked && p.stage==='pay' && s.amounts && <small>송금 절차가 시작되어 금액을 변경할 수 없어요.</small>}
    {s?.changed && <small>참여자가 바뀌었어요. 새로 금액을 정하고 동의해 주세요.</small>}
    {s && !s.amounts && !proposal && <small>전원이 모인 뒤 금액을 제안하고 모두 동의해야 송금할 수 있어요.</small>}
    {proposal && <>
      <small>{users[proposal.by]?.name}님의 제안 · {proposal.yes.length}/{p.cap}명 동의 · {proposal.reason}</small>
      {adjustable && <div className="flex">
        <button onClick={()=>vote('declineSplit')}>{proposal.by===u?'제안 철회':'거절'}</button>
        {!proposal.yes.includes(u) && <button className="end" onClick={()=>vote('approveSplit')}>이 금액에 동의</button>}
      </div>}
    </>}
    {editing && adjustable && <SplitDialog key={p.id+':'+s?.seq} p={p} close={()=>edit(false)}/>}
  </section>
}
