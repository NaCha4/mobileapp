// Listing availability is independent of each borrower's bilateral transaction.
function Inventory() {
  const {posts,u} = useApp()
  const mine = posts.filter(p => p.lend && p.host === u && !p.deleted)
  return <div className="narrow stack">
    <div className="heading"><h2>등록한 물건 {mine.length}개</h2>
      <button className="accent flex" onClick={()=>go('new/lend')}><I n="Plus" s={18}/>물건 추가</button></div>
    {!mine.length && <Empty icon="Package" title="아직 등록한 물건이 없어요" sub="한 번 등록하면 반납 후에도 다시 빌려줄 수 있어요."/>}
    {mine.map(s=>{
      const deals = posts.filter(p=>p.stockId===s.id)
      const active = deals.find(p=>['using','return'].includes(p.stage))
      const next = s.slots[0]
      return <article key={s.id} className="stock-card">
        <Row x={s} hint={active ? '대여 중' : status(s)}/>
        <div className="flex">
          <small>완료 {deals.filter(p=>p.stage==='done').length}회 · 예약 {s.slots.length}건</small>
          <button className="accent end" onClick={()=>go('detail/'+s.id)}>관리하기</button>
        </div>
        {next && <small>{active ? date(active.end)+' 반납 예정' : date(next.at)+' 다음 예약'}</small>}
      </article>
    })}
  </div>
}

function StockDetail() {
  const {p:s,posts,u,users,me,guard,run,show,session} = useApp()
  const [v,set] = use(()=>{
    const wanted = session.screens.get('match/'+s.id)
    return wanted && wanted.at > Date.now() && slotFree(s,wanted.at,wanted.end)
      ? { at:local(wanted.at),end:local(wanted.end) } : initialDates(s)
  })
  const [sending,wait] = use(false)
  effect(()=>{if(!s.deleted) rememberRecent(session.viewed,s.id)},[s.id,s.deleted,session])
  if (s.deleted) return <Empty title="삭제된 물건이에요"/>
  const mine = s.host===u
  const deals = posts.filter(p=>(p.stockId===s.id || p.listingId===s.id) && p.members.includes(u))
  const room = s.npcLender ? u : s.host
  const current = deals.find(p=>!ended(p))
  const start = Date.parse(v.at), end = Date.parse(v.end)
  const price = rentalCost(s,start,end)
  const valid = start>Date.now()+1000 && validDuration(end-start) && slotFree(s,start,end) && price<=10000000
  const open = !s.paused && left(s)>0
  const owner = users[s.host]
  async function book() {
    if (!valid || sending) return
    wait(true)
    const result = await run('book',{at:start,end})
    wait(false)
    if (result?.created) go('chat/'+result.created+'/'+room)
  }
  return <div className="stack narrow stock-detail">
    {s.image && <img src={s.image} className="stock-cover" alt={s.title}/>}
    <div className="stock-title">
      {!s.image && <Picture x={s}/>}
      <div className="grow">
        <small className="accent">{status(s)} · {s.category}</small>
        <h2>{s.title}</h2>
        <strong>{s.price ? s.period+' '+money(s.price) : '무료'}</strong> <small>보증금 {money(s.deposit)}</small>
      </div>
    </div>
    <section className="stock-card stack">
      {s.npcLender && <small className="accent">NPC 대여 체험 · 실제 물건 전달이나 결제는 없어요.</small>}
      <button className="flex" onClick={()=>go('profile/'+s.host)}>
        <Avatar user={owner}/><b>{owner.name}</b><small>소유자 · {owner.score?'★ '+owner.score:'평가 전'}</small>
        <I n="ChevronRight" s={16}/>
      </button>
      <div><small>물품 상태 · {s.condition}</small><p>{s.items}</p>{s.body && <p>{s.body}</p>}</div>
      <div className="flex"><I n="MapPin" s={18}/>{s.place}</div>
      <div className="flex"><I n="Clock3" s={18}/>{date(s.from)} ~ {date(s.at)}</div>
      {!!s.slots.length && <div className="stock-slots">
        <b>예약된 시간</b>
        {s.slots.map(x=><small key={x.id}>{date(x.at)} ~ {date(x.end)}</small>)}
      </div>}
    </section>
    {mine ? <>
      <div className="stock-options">
        <button onClick={()=>run('pauseItem',{},s.paused?'다시 공개했어요.':'새 대여 신청을 중지했어요.')}>
          {s.paused?'다시 공개':'일시 중지'}</button>
        <button disabled={!!s.slots.length} onClick={()=>go('edit/'+s.id)}>{left(s)<1?'기간 연장':'정보 수정'}</button>
        <button disabled={!!s.slots.length} onClick={()=>show({action:'delete',title:'이 물건을 삭제할까요?',text:'기존 거래 기록은 유지돼요.'})}>삭제</button>
      </div>
      {!!s.slots.length && <small>확정된 예약이 끝나면 물건 정보를 수정하거나 삭제할 수 있어요.</small>}
      {open && <MatchPanel item={s}/>}
      <div><h3>신청 및 대여 내역</h3>
        {!deals.length && <p className="muted">아직 대여 신청이 없어요.</p>}
        {deals.map(p=><button className="line" key={p.id} onClick={()=>go('chat/'+p.id+'/'+u)}>
          <span>{users[p.host]?.name}<small>{date(p.at)} ~ {date(p.end)}</small></span>
          <b className="accent" data-tone={statusTone(p)}>{status(p)}</b><I n="ChevronRight" s={18}/>
        </button>)}
      </div>
      <Btn kind="sub" onClick={()=>go('inventory')}>내 물건 관리</Btn>
    </> : <>
      {!current && open && <section className="stock-card stack">
        <h3>언제 필요하세요?</h3>
        <Field label="빌릴 시간" type="datetime-local" value={v.at} onChange={e=>set({...v,at:e.target.value})}/>
        <Field label="반납할 시간" type="datetime-local" value={v.end} onChange={e=>set({...v,end:e.target.value})}/>
        <div className="stock-options">{[1,3,24].map(n=><button key={n} disabled={!start}
          onClick={()=>set({...v,end:local(start+n*rentalHour)})}>{n===24?'하루':n+'시간'}</button>)}</div>
        {valid ? <div className="stock-slots"><b>예상 대여료 {money(price)}</b>
          <small>보증금 포함 {money(price+s.deposit)}{s.price>0 && s.period!=='건당'?' · '+(s.period==='하루'?'24시간':'1시간')+' 단위 올림':''}</small>
          <small>{s.npcLender ? '채팅에서 거래 수락을 누르면 선택한 시간이 예약돼요.' : '채팅에서 양쪽이 조건에 동의하면 예약이 확정돼요.'}</small>
        </div> : <small className="trade-warning" role="alert">예약 시간을 피해 대여 가능 기간 안에서 1분~90일을 선택해 주세요.</small>}
      </section>}
      <div className="flex muted">
        <button onClick={()=>guard(()=>show({action:'report',title:'운영자에게 신고',input:'신고 사유와 상황'}))}>신고하기</button>
        <button className="end" onClick={()=>run('block',{target:s.host})}>{me?.blocked.includes(s.host)?'차단 해제':'차단'}</button>
      </div>
      <div className="dock">{current ? <Btn onClick={()=>go('chat/'+current.id+'/'+room)}>거래 채팅 열기</Btn> :
        <Btn disabled={!open || !valid || sending || me?.blocked.includes(s.host)} onClick={()=>guard(()=>show({
          title:s.npcLender?'NPC 대여를 체험할까요?':'대여를 신청할까요?',text:s.title+' · '+date(start)+' ~ '+date(end)+' · 예상 대여료 '+money(price),submit:book,
        }))}>{open?'빌리고 싶어요':'현재 신청할 수 없어요'}</Btn>}</div>
    </>}
  </div>
}
function initialDates(s) {
  let at = Math.ceil(Math.max(Date.now()+15*60000,s.from)/60000)*60000
  for (const x of s.slots) {
    if (at + rentalHour <= x.at) break
    if (at < x.end) at = x.end
  }
  if (at >= s.at) at = Math.max(s.from,Math.ceil((Date.now()+60000)/60000)*60000)
  return { at:local(at), end:local(Math.max(at+60000,Math.min(s.at, at+rentalHour))) }
}

// Only compare open listings in memory. Photo keywords are reviewed with the post.
function rentalMatches(posts, item, u, me) {
  const clean = s => (s || '').normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g,'')
  const words = p => [p.title,p.items,p.tags].filter(Boolean).join(' ').split(/[\s,·/]+/).map(clean)
    .filter(w => w.length > 1 && !['대여','구해요','빌려드려요','빌려요','구합니다','필요해요'].includes(w))
  const tokens = words(item)
  if (!tokens.length) return []
  return posts.flatMap(p => {
    if (p.kind !== 'rent' || p.deleted || p.paused || p.npc || p.booking || p.host === u ||
        p.stage !== 'open' || !!p.lend === !!item.lend || me?.blocked.includes(p.host)) return []
    const s = item.lend ? item : p, r = item.lend ? p : item
    if (!(r.at > Date.now() && r.end > r.at && slotFree(s,r.at,r.end))) return []
    const other = words(p)
    const overlap = tokens.some(x => other.some(y => x.includes(y) || y.includes(x)))
    if (!overlap) return []
    const a = clean(s.place), b = clean(r.place)
    const nearby = a && b && (a.includes(b) || b.includes(a))
    const fee = rentalCost(s,r.at,r.end)
    const score = (nearby ? 6 : 0) + (fee <= r.price ? 3 : 0) + (s.category === r.category ? 2 : 0)
    return [{p,score,nearby,fee,r}]
  }).sort((a,b) => b.score-a.score || a.r.at-b.r.at)
}
function MatchPanel({ item, draft=false }) {
  const {posts,u,me,session} = useApp()
  const matches = rentalMatches(posts,item,u,me)
  if (!matches.length) return null
  return <section className="stock-matches">
    <h3><I n="Sparkles" s={18}/>{item.lend ? '이 물건을 찾는 요청' : '일정이 맞는 물건'} {matches.length}건</h3>
    <small>{draft ? '등록 전 추천 · ' : ''}물품명과 기간이 맞는 글을 장소와 비용 순으로 보여드려요.</small>
    {matches.slice(0,3).map(({p,nearby,fee,r}) =>
      <button key={p.id} type="button" onClick={() => {
        if (p.lend) session.screens.set('match/'+p.id,{at:r.at,end:r.end})
        else if (item.id) session.screens.set('link/'+p.id,item.id)
        go('detail/'+p.id)
      }}>
        <span><strong>{p.title}</strong><small>{p.place} · {date(r.at)}{nearby ? ' · 같은 장소' : ''}</small></span>
        <b>{item.lend ? '희망 ' + money(p.price) : fee ? money(fee) : '무료'}</b>
      </button>)}
  </section>
}
async function stockImage(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8000000) throw Error()
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    for (const width of [640,480,340,240]) {
      const ratio = Math.min(1,width/Math.max(bitmap.width,bitmap.height))
      canvas.width = Math.max(1,Math.round(bitmap.width*ratio))
      canvas.height = Math.max(1,Math.round(bitmap.height*ratio))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle='#fff'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const data = canvas.toDataURL('image/jpeg',.76)
      if (data.length<=60000) return data
    }
    throw Error()
  } finally { bitmap.close() }
}

function LendEditor() {
  const {p, u, act, say, session, route} = useApp()
  const [v,set] = use(() => session.screens.get(route+'/stock') || {
    key:crypto.randomUUID(), title:p?.title || '', items:p?.items || '', category:p?.category || '',
    tags:p?.tags || '', image:p?.image || '', place:p?.place || '', condition:p?.condition || '',
    price:p?.price ?? '', deposit:p?.deposit ?? 0, period:p?.period || '건당', body:p?.body || '',
    from:local(p?.from || Date.now()), at:local(p?.at || Date.now()+7*24*rentalHour), revision:p?.revision,
  })
  const {ask,pending,error} = useAi()
  const [reading,read] = use(false), [saving,save] = use(false)
  const active = ref(true)
  React.useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const disabled = reading || pending || saving
  function update(changes) {
    if (!active.current) return
    const next = {...v,...changes}
    set(next)
    session.screens.set(route+'/stock',next)
  }
  if (p && (!p.lend || p.host!==u || p.deleted || p.slots.length))
    return <Empty title="지금은 물건을 수정할 수 없어요" sub="예약이 끝난 뒤 다시 시도해 주세요."/>
  const category = v.category || suggestCategory('rent',v.title,v.items,'기타')
  const item = {...v, lend:true, slots:[], category, from:Date.parse(v.from), at:Date.parse(v.at),
    price:+v.price,deposit:+v.deposit, items:v.items.trim() || v.title.trim()}
  const input = (name,label,type='text',props={}) => <Field label={label} name={name} type={type}
    value={v[name]} onChange={e=>update({[name]:e.target.value})} {...props}/>
  async function choosePhoto(e) {
    const file = e.target.files[0]
    e.target.value=''
    if (!file) return
    read(true)
    try { update({image:await stockImage(file), tags:''}) }
    catch { if (active.current) say('8MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.') }
    finally { read(false) }
  }
  async function submit(e) {
    e.preventDefault()
    if (disabled) return
    if (!v.title.trim() || !v.place.trim() || !v.condition) return say('물품명, 상태와 장소를 확인해 주세요.')
    if (item.at < Math.max(item.from,Date.now()) + 60000) return say('대여 종료 시각을 확인해 주세요.')
    if (p && p.revision!==v.revision) return say('물건 정보가 변경됐어요. 목록에서 다시 확인해 주세요.')
    save(true)
    const result = await act(p?'editItem':'listItem',{...item,pid:p?.id},p?'물건을 수정했어요.':'물건을 등록했어요.')
    save(false)
    if (result) {
      session.screens.delete(route+'/stock')
      location.replace('#detail/'+(result.created || p.id))
    }
  }
  return <form className="stack narrow trade-form stock-editor" onSubmit={submit}>
    <fieldset disabled={disabled} className="stack">
      <div className="stock-photo">
        {v.image && <img src={v.image} alt="등록할 물건"/>}
        <label><I n="Camera" s={23}/>{reading?'사진 준비 중…':v.image?'사진 변경':'물품 사진 추가'}
          <input type="file" aria-label="물품 사진" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto}/>
        </label>
        {v.image && <button type="button" onClick={()=>update({image:'',tags:''})}>삭제</button>}
      </div>
      {v.image && <small>사진은 등록하면 인증 회원에게 공개돼요. 얼굴과 개인정보가 없는지 확인해 주세요.</small>}
      {v.image && aiReady() && <div className="ai-card">
        <AiButton disabled={disabled} onClick={() => ask({task:'lendPhoto',image:v.image}, data => {
          const name = data.name
          if (!name) return say('물품을 구분하기 어려워요. 직접 적어 주세요.')
          update({title:v.title || name,items:v.items || data.items || name,body:v.body || data.description || '',
            tags:v.tags || (data.keywords || []).join(', ')})
        })}>{pending?'사진을 읽고 있어요…':'AI로 사진에서 초안 작성'}</AiButton>
        <small>누르면 선택한 사진이 OpenAI에 전달돼요. 얼굴과 개인정보는 제외해 주세요.</small>
        {error && <small role="alert">{error}</small>}
      </div>}
      <div className="trade-section">
        {input('title','물품명','text',{placeholder:'예시 · 공학용 계산기 FX-991',maxLength:45})}
        {v.tags && input('tags','AI 추천 검색어','text',{maxLength:110,required:false})}
        <Dropdown label="카테고리" options={cats.rent.map(c=>[c,c])} value={category} onChange={category=>update({category})}/>
        <h3>물품 상태</h3>
        <div className="stock-options">{['새것','양호','사용감 있음'].map(c=>
          <button type="button" key={c} aria-pressed={v.condition===c} onClick={()=>update({condition:c})}>{c}</button>)}</div>
        {input('items','구성품 (선택)','text',{required:false,maxLength:250,placeholder:'비워 두면 물품명으로 등록돼요'})}
      </div>
      <div className="trade-section">
        <h3>대여 가능 기간</h3>
        <div className="stock-options">{[1,7,30].map(n=><button key={n} type="button"
          onClick={()=>update({from:local(Date.now()),at:local(Date.now()+24*rentalHour*n)})}>지금부터 {n}일</button>)}</div>
        {input('from','대여 가능 시작','datetime-local')}
        {input('at','반납 가능 기한','datetime-local')}
        {input('place','거래 장소','text',{maxLength:45,placeholder:'예시 · 학술정보관 정문'})}
      </div>
      <div className="trade-section">
        <h3>대여 비용</h3>
        <div className="stock-options">{['건당','시간당','하루','무료'].map(c=><button key={c} type="button"
          aria-pressed={c==='무료'?v.price===0:v.price!==0 && v.period===c}
          onClick={()=>update(c==='무료'?{price:0,period:'건당'}:{period:c,price:v.price===0?'':v.price})}>{c}</button>)}</div>
        <div className="grid">{input('price','대여료 (원)','number',{min:0,max:10000000,inputMode:'numeric'})}
          {input('deposit','보증금 (원)','number',{min:0,max:10000000,inputMode:'numeric'})}</div>
        <small>입금 계좌는 채팅에서 조건을 제안할 때 선택해요. 글에 계좌번호를 적지 마세요.</small>
      </div>
      {input('body','설명과 주의사항 (선택)','text',{maxLength:700,required:false})}
    </fieldset>
    <MatchPanel item={item} draft/>
    <Btn type="submit" disabled={disabled}>{p?'수정 완료':'물건 등록하기'}</Btn>
  </form>
}
