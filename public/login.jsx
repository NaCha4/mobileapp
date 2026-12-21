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

function ServiceTermsLink() {
  const dialog = ref()
  const title = '에리카쉐어 서비스 이용약관'
  const close = () => dialog.current.close()
  return <>
    <a className="policy-link" href="#service-terms" aria-haspopup="dialog"
      onClick={event => {
        event.preventDefault()
        dialog.current.showModal()
      }}>서비스 이용약관</a>
    {ReactDOM.createPortal(
      <dialog id="service-terms" ref={dialog} aria-labelledby="terms-title">
        <div className="terms-heading">
          <h2 id="terms-title">{title}</h2>
          <Icon n="X" label="약관 닫기" onClick={close} />
        </div>
        <div className="terms-body">
          <p>에리카쉐어에서는 학교 이메일 인증 회원과 게스트가 함께 음식을 주문하고 물건을 빌리거나 빌려줄 수 있습니다.</p>
          <p className="terms-notice"><strong>송금과 환불은 회원이 직접 처리합니다.</strong>앱에서 ‘송금 완료’를 눌러도 돈이 이체되지 않습니다. 입금 확인 전에는 실제 계좌 내역을 확인해 주세요.</p>
          <details>
            <summary>가입과 계정 관리</summary>
            <p>게스트는 학교 이메일 인증 없이 실제 거래에 참여할 수 있습니다. 로그아웃하거나 브라우저 데이터를 지우면 기존 게스트 계정에 다시 접근할 수 없습니다. 진행 중인 거래를 먼저 마쳐 주세요.</p>
            <p>본인의 한양대 이메일로 처음 인증하면 회원가입이 완료됩니다. 이메일 인증은 해당 주소의 사용 권한만 확인하며, 재학 여부나 소속 캠퍼스까지 확인하지는 않습니다.</p>
            <p>다른 사람의 이메일을 사용하거나 계정과 인증번호를 공유하지 마세요. 공용 기기에서는 사용 후 로그아웃해 주세요.</p>
          </details>
          <details>
            <summary>음식 반띵과 수령</summary>
            <p>파티장은 메뉴, 인원, 배달비와 할인을 반영한 비용, 수령 장소와 시간을 정확히 안내합니다. 참여자는 본인 부담액과 음식 배분 방식을 확인한 뒤 참여해 주세요.</p>
            <p>모집이 끝나면 참여자는 안내된 금액을 송금하고 파티장은 입금을 확인한 뒤 주문합니다. 파티장은 주문 내역과 수령 방법을 공유하고, 참여자는 음식을 받은 뒤 수령을 확인합니다.</p>
          </details>
          <details>
            <summary>물품 대여와 반납</summary>
            <p>소유자는 대여할 권한이 있는 물품만 등록하고 구성품과 하자를 알립니다. 양쪽이 대여 기간, 장소, 대여료, 보증금에 동의하면 예약이 확정됩니다.</p>
            <p>물품을 주고받을 때와 반납할 때 양쪽이 상태와 구성품을 확인합니다. 분실·파손이나 반납 지연이 생기면 즉시 상대방에게 알리고 처리 방법을 협의해 주세요. 소유자는 반납 확인 후 약속한 조건에 따라 보증금을 돌려줍니다.</p>
          </details>
          <details>
            <summary>계좌 공개와 거래 취소</summary>
            <p>대표계좌는 반띵 파티를 만들거나 물건을 빌려줄 때 기본으로 선택됩니다. 선택한 은행명, 계좌번호와 예금주는 송금 단계부터 해당 거래 참여자가 조회할 수 있습니다. 저장한 계좌를 변경해도 기존 거래의 입금 안내는 바뀌지 않습니다.</p>
            <p>취소가 필요하면 주문이나 물품 전달 여부를 확인하고 상대방과 환불 금액과 방법을 정해 주세요. 대화 삭제로 진행 중인 거래나 문의가 종료될 수 있습니다. 반띵은 파티 전체가 종료될 수 있으며, 취소나 대화 삭제로 환불·반납이 자동 처리되지는 않습니다.</p>
          </details>
          <details>
            <summary>게시글·채팅과 개인정보</summary>
            <p>등록한 모집 글과 물품 사진은 게스트를 포함한 모든 로그인 사용자에게 보입니다. 반띵 채팅은 파티원끼리, 대여 문의는 작성자와 해당 문의자가 나눕니다. 다른 사람의 개인정보나 대화 내용을 허락 없이 공개하지 마세요.</p>
            <p>계좌와 첨부 사진을 제외한 작성 내용은 이 브라우저에 임시 저장되며, 등록이나 수정을 마치면 임시 저장본을 지웁니다. 게시글과 채팅에 계좌번호, 연락처, 인증번호를 적지 마세요.</p>
          </details>
          <details>
            <summary>AI 기능과 외부 정보 처리</summary>
            <p>아래 기능을 사용하면 해당 정보가 외부 AI 서비스로 전송됩니다. 사진의 얼굴, 주소, 연락처와 결제 정보는 선택 전에 가려 주세요.</p>
            <ul>
              <li><b>글쓰기</b> 한 줄 초안은 입력한 요청 문장을, 물품 사진 초안은 크기를 줄인 사진을 보냅니다.</li>
              <li><b>주문 사진</b> 사진을 선택하면 메뉴와 금액을 읽기 위해 전송합니다. 인식에 실패하면 기기에서 다시 읽습니다. 전송을 원하지 않으면 직접 입력하세요.</li>
              <li><b>채팅</b> 번역할 때는 선택한 메시지를, 거래 조건을 채울 때는 최근 대화 최대 12개를 보냅니다. 대화로 조건을 채우기 전에 상대방의 동의를 받아 주세요.</li>
              <li><b>가상 상대</b> 답변을 생성할 때 거래 조건과 새 메시지를 포함한 최근 대화 최대 10개를 보냅니다. 가상 상대와의 거래는 시연용으로, 실제 송금이나 물품 전달을 하지 않습니다.</li>
            </ul>
            <p>AI가 제안한 내용은 틀릴 수 있습니다. 등록하거나 동의하기 전에 품목, 금액과 일정을 직접 확인해 주세요.</p>
            <a className="accent" href="https://openai.com/policies/privacy-policy/" target="_blank" rel="noopener noreferrer">외부 처리업체 개인정보처리방침</a>
          </details>
          <details>
            <summary>이용 수칙과 신고</summary>
            <p>허위 모집, 입금 내역 조작, 사칭, 욕설, 괴롭힘, 반복 광고와 타인의 권리를 침해하는 게시물을 금지합니다. 후기는 실제 거래 경험을 바탕으로 작성해 주세요.</p>
            <p>문제가 생기면 거래 조건과 대화 기록을 보관하고 앱에서 신고해 주세요. 운영자는 신고 내용을 검토하며, 처리 결과는 내 활동의 설정에서 ‘내 신고 내역’으로 확인할 수 있습니다.</p>
          </details>
          <details>
            <summary>회원 탈퇴와 기록 보관</summary>
            <p>정산, 반납과 확정된 예약을 먼저 마치거나 취소한 뒤 내 활동의 설정에서 계정을 삭제할 수 있습니다. 삭제한 계정은 복구할 수 없습니다.</p>
            <p>프로필과 저장한 계좌는 삭제되고 모집 글과 대여 물품은 내려갑니다. 상대방의 대화에는 이전 메시지가 ‘삭제된 사용자’ 이름으로 남습니다. 거래 후기, 신고 기록과 일부 거래 증빙도 남을 수 있습니다.</p>
          </details>
        </div>
        <div className="terms-footer"><Btn onClick={close}>닫기</Btn></div>
      </dialog>, document.body)}
  </>
}

function Login() {
  const { demo, act, say, otp, link, loginError, loginNotice, clearNotice } = useApp()
  const [email, setEmail] = use(''),
    [code, setCode] = use(''),
    [sent, save] = use(null),
    [busy, wait] = use(false),
    [joining, join] = use(false),
    [seconds, countdown] = use(0)
  const form = ref(null), notice = ref(null)
  const web = Boolean(window.ericaWeb)
  const emailLink = web && !otp
  const verifying = !emailLink && Boolean(sent)
  const sending = sent?.pending
  const failed = sent?.failed
  const expired = verifying && !sending && !failed && seconds === 0
  const cooldown = Math.max(0, seconds - 150)
  const title = verifying ? '인증번호를 입력해 주세요'
    : link ? '이메일 주소를 확인해 주세요'
    : sent ? '메일함을 확인해 주세요'
    : '학교 이메일을 입력해 주세요'
  const ready = email.trim() && !sending && (!verifying || code.length === 6 || expired || failed)
  const action = link ? '인증 완료'
    : emailLink ? (sent ? '링크 다시 받기' : '로그인 링크 받기')
    : expired || failed ? '인증 코드 다시 받기'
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
    if (!verifying || sent.failed) return
    const tick = () => countdown(Math.max(0, Math.ceil((sent.deadline - Date.now()) / 1000)))
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [sent, verifying])

  async function send() {
    if (busy || sending) return
    clearNotice?.()
    if (!/^[a-z0-9._+-]{1,64}@hanyang\.ac\.kr$/i.test(email.trim()))
      return say('한양대 이메일을 입력해 주세요.')
    const started = Date.now()
    if (emailLink) wait(true)
    else {
      setCode('')
      countdown(180)
      save({ started, pending: true, deadline: started + 180000 })
    }
    const result = await act('code', { email })
    wait(false)
    if (!result) {
      if (!emailLink) save({ started, failed: true })
      return
    }
    const remaining = result.remaining ?? 180000
    countdown(Math.ceil(remaining / 1000))
    // Keep the same field and any digits entered while the mail was in flight.
    save({ ...result, started, deadline: Date.now() + remaining })
    if (!web) say(demo ? '데모용 코드를 만들었어요.' : '인증 메일을 보냈어요.')
  }
  async function submit(e) {
    e.preventDefault()
    if (busy || !ready) return
    if (!link && (!verifying || expired || failed)) return send()
    clearNotice?.()
    wait(true)
    const result = await act('login', link ? { email } : { email, code, id: sent.id })
    if (result?.me && !web) go('home')
    wait(false)
  }
  async function enterGuest() {
    if (busy) return
    clearNotice?.()
    join(true)
    wait(true)
    try {
      const result = await act('guest')
      if (result?.me) go('home')
    } finally {
      join(false)
      wait(false)
    }
  }

  return (
    <form ref={form} className={web ? 'login-form' : 'narrow stack'} onSubmit={submit}>
      <div className={web ? 'login-body' : 'stack'}>
        {web ? (
          <>
            <div className="brand"><img src="./mark.svg?v=fast1" alt="" /><span>에리카쉐어</span></div>
            <LoginTitle key={title} text={title} delay={sent ? 80 : 120} />
            {window.ericaWeb.development && <p className="login-help">로컬 테스트용 계정이에요. 메일 대신 화면에 인증번호가 표시돼요.</p>}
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
            readOnly={busy || Boolean(sending)}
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
          <div className="login-code" key={sent.started}>
            <label className="login-field">
              <input
                autoFocus
                autoComplete="one-time-code"
                inputMode="numeric"
                enterKeyHint="go"
                pattern="[0-9]{6}"
                placeholder="숫자 6자리"
                required={!expired && !failed}
                disabled={expired || failed}
                readOnly={busy}
                value={code}
                onChange={(e) => {
                  clearNotice?.()
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
              />
              <span>인증번호</span>
              {!failed && <time role="timer" aria-label="남은 시간">
                {expired ? '만료' : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}
              </time>}
            </label>
            {sent.hint && <p>데모 코드 {sent.hint}</p>}
            {failed ? (
              !loginNotice && <p className="login-help" role="status">메일을 보내지 못했어요. 다시 받아 주세요.</p>
            ) : expired ? (
              <p className="login-help" role="status">인증 시간이 지났어요. 새 코드를 받아 주세요.</p>
            ) : (
              <div className="login-resend">
                <span>{sent.hint ? '새 코드가 필요한가요?' : '메일이 오지 않았나요?'}</span>
                <button type="button" onClick={send} disabled={busy || sending || cooldown > 0}>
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
          {busy && !joining ? (verifying && !expired || link ? '확인 중…' : '보내는 중…') : action}
          {web && !busy && <I n="ArrowRight" s={20} />}
        </Btn>
        {web && !sent && !link && <>
          <button type="button" className="guest-login" disabled={busy} onClick={enterGuest} aria-describedby="guest-note">
            <I n="UserRound" s={19}/>{joining ? '입장 중…' : '게스트로 로그인'}
          </button>
          <small id="guest-note">실제 거래가 가능해요. 로그아웃하면 계정을 복구할 수 없어요.</small>
        </>}
        <ServiceTermsLink />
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
