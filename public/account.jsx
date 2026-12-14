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
