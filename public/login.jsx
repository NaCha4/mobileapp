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
      onClick={() => dialog.current.showModal()}>채팅 및 글쓰기 이용약관</button>
    <dialog ref={dialog} aria-label="채팅 및 글쓰기 이용약관" onCancel={e => e.stopPropagation()}>
      <div className="sheet stack writing-policy">
        <Icon n="X" label="약관 닫기" onClick={() => dialog.current.close()} />
        <h2>채팅 및 글쓰기 이용약관</h2>
        <div>
          <h3>작성 내용 임시 저장</h3>
          <p>계좌와 첨부 사진을 제외한 작성 내용은 이 브라우저에 임시 저장돼요. 글을 등록하거나 수정을 완료하면 임시 저장본을 지워요.</p>
        </div>
        <div>
          <h3>채팅과 외부 정보 처리</h3>
          <p>일부 대화에서는 답변을 생성하기 위해 메시지를 보낼 때 거래 조건과 최근 대화 최대 10개를 외부 서비스에 전송해요. 연락처나 계좌를 적지 마세요.</p>
          <a className="accent" href="https://openai.com/policies/privacy-policy/" target="_blank" rel="noopener noreferrer">외부 처리업체 개인정보처리방침</a>
        </div>
        <div>
          <h3>한 줄로 초안 작성</h3>
          <p>‘입력칸에 채우기’를 누르면 초안 요청 문장을 외부 서비스에 보내요. 계좌번호나 연락처 등 개인정보는 적지 마세요.</p>
        </div>
        <div>
          <h3>채팅 번역과 거래 조건</h3>
          <p>번역을 누르면 선택한 메시지를 외부 서비스에 보내요.</p>
          <p>채팅에서 거래 조건을 채우면 최근 대화 최대 12개를 외부 서비스에 보내요. 상대방의 동의를 먼저 받고, 제안 전에 내용을 확인해 주세요.</p>
        </div>
        <div>
          <h3>주문 사진 인식</h3>
          <p>반띵 글에서 주문 사진을 선택하면 외부 서비스로 보내 메뉴와 금액을 읽어요. 주소, 연락처, 결제 정보는 미리 가려 주세요.</p>
          <p>사진 인식에 실패하면 기기에서 다시 읽어요. 사진을 보내지 않고 직접 입력해도 돼요.</p>
          <h3>빌려줄 물건 등록</h3>
          <p>‘사진으로 초안 작성’을 누르면 크기를 줄인 사진이 외부 서비스에 전달돼요. 물품명, 구성품, 설명과 검색어를 제안받을 수 있어요. 등록한 사진과 글은 인증 회원에게 공개돼요. 얼굴과 개인정보는 제외하고, 실제 구성품과 상태를 확인해 주세요.</p>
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
          <p>채팅, 초안 작성, 사진 인식, 번역에 사용하는 정보를 확인할 수 있어요.</p>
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
