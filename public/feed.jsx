const promotions = [
  { kind: 'food', image: './photos/share-pizza.jpg?v=2', title: '배달비도', subtitle: '반띵할래요?', link: '반띵 파티 찾기' },
  { kind: 'rent', image: './photos/campus-rental.jpg', title: '잠깐 쓸 땐', subtitle: '빌려 써요!', link: '대여 요청 보기' },
]
function HomeBanners() {
  const [slide, setSlide] = use(0),
    [direction, setDirection] = use(null),
    start = ref(null)
  function move(step) {
    setDirection(step > 0 ? 'next' : 'previous')
    setSlide((i) => (i + step + promotions.length) % promotions.length)
  }
  effect(() => {
    const autoplay = matchMedia('(max-width: 799px) and (prefers-reduced-motion: no-preference)')
    let timer
    function schedule() {
      clearTimeout(timer)
      if (!autoplay.matches || document.hidden) return
      timer = setTimeout(() => {
        if (start.current || document.activeElement?.matches('.banner:focus-visible')) schedule()
        else move(1)
      }, 5000)
    }
    schedule()
    autoplay.addEventListener('change', schedule)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      autoplay.removeEventListener('change', schedule)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [slide])
  function endSwipe(e) {
    const from = start.current
    start.current = null
    if (!from || e.touches.length || matchMedia('(min-width: 800px)').matches) return
    const to = e.changedTouches[0]
    const dx = to.clientX - from.clientX
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(to.clientY - from.clientY))
      move(dx < 0 ? 1 : -1)
  }
  return (
    <div
      className="banners"
      role="group"
      aria-label="추천 서비스"
      data-direction={direction}
      onTouchStart={(e) => (start.current = e.touches.length === 1 ? e.touches[0] : null)}
      onTouchCancel={() => (start.current = null)}
      onTouchEnd={endSwipe}
    >
      {promotions.map(({ kind, image, title, subtitle, link }, i) => (
        <button
          key={kind}
          className={'banner b' + i + (i === slide ? ' current' : '')}
          onClick={() => go(kind)}
        >
          <img src={image} alt="" draggable={false} />
          <strong>{title}<br /><em>{subtitle}</em></strong>
          <span className="flex">{link}<I n="ArrowRight" s={16} /></span>
        </button>
      ))}
      <div className="pager">
        <button aria-label="다음 배너" onClick={() => move(1)}>
          {slide + 1} / {promotions.length}
        </button>
      </div>
    </div>
  )
}
function Home() {
  const rail = ref()
  const [edges, setEdges] = use([true, true])
  const { posts, me, u, guard } = useApp()
  const open = posts.filter((p) => !p.paused && !p.booking && p.stage === 'open' && left(p) > 0 && !me?.blocked.includes(p.host))
  const foods = open.filter((p) => p.kind === 'food').sort((a, b) => a.at - b.at),
    rent = open.filter((p) => p.kind === 'rent')
  const active = posts.filter((p) => !p.lend && !p.inactive && p.members.includes(u) && !ended(p))
  const priority = priorityDeals(active, u)[0]
  effect(() => {
    const node = rail.current
    function update() {
      setEdges([node.scrollLeft < 1, node.scrollLeft + node.clientWidth >= node.scrollWidth - 1])
    }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    node.addEventListener('scroll', update)
    update()
    return () => {
      observer.disconnect()
      node.removeEventListener('scroll', update)
    }
  }, [foods.length])
  function moveCard(step) {
    const [first, second] = rail.current.children
    if (second) rail.current.scrollBy({
      left: step * (second.offsetLeft - first.offsetLeft),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <>
      {priority && <ActionLink post={priority}/>}
      <HomeBanners />
      {!priority && active.length > 0 && (
        <button className="strip" onClick={() => go('activity')}>
          <I n="Clock3" s={18} />
          진행 중인 거래 {active.length}건<span>{status(active[0])}</span>
          <I n="ChevronRight" s={16} />
        </button>
      )}
      <Section title="곧 마감되는 반띵" link="food" controls={
        <div className="rail-controls">
          {!edges.every(Boolean) && <>
            <button aria-label="이전 반띵" disabled={edges[0]} onClick={() => moveCard(-1)}><I n="ChevronLeft" s={18}/></button>
            <button aria-label="다음 반띵" disabled={edges[1]} onClick={() => moveCard(1)}><I n="ChevronRight" s={18}/></button>
          </>}
        </div>
      }>
        <div className="rail" ref={rail}>
          {foods.slice(0, 6).map((x) => (
            <Food key={x.id} x={x} />
          ))}
        </div>
        {!foods.length && (
          <Empty title="지금 모집 중인 파티가 없어요"><button className="accent reset-search" onClick={() => guard(() => go('new/food'))}>첫 파티 만들기</button></Empty>
        )}
      </Section>
      <Section title="캠퍼스 물품 대여" link="rent">
        <div className="rows">
          {rent.slice(0, 4).map((x) => (
            <Row key={x.id} x={x} />
          ))}
        </div>
        {!rent.length && <Empty title="지금 올라온 대여 글이 없어요"><button className="accent reset-search" onClick={() => guard(() => go('new/lend'))}>물건 빌려주기</button></Empty>}
      </Section>
    </>
  )
}
function customThumbnail(photo) {
  return typeof photo === 'string' && photo.length <= 60000 && photo.startsWith('data:image/jpeg;base64,/9j/') ? photo : ''
}
function Picture({ x }) {
  if (x.lend && x.image) return <img className="pic" src={x.image} alt="" loading="lazy" />
  if (customThumbnail(x.photo)) return <img className="pic" src={x.photo} alt="" />
  const icon = categoryCatalog[x.kind]?.[x.category]?.icon ||
    (x.lend && categoryIcons[x.category]) || x.photo
  return /^[a-z]+$/.test(x.photo) ? (
    <img className="pic" src={'./photos/' + x.photo + '.jpg'} alt="" />
  ) : (
    <div className={'tile ' + icon}>
      <I n={icon} s={32} />
    </div>
  )
}
function Food({ x }) {
  return (
    <article className="food">
      <button onClick={() => go('detail/' + x.id)}>
        <div className="shot">
          <Picture x={x} />
          <span className="clock" data-tone={statusTone(x)}>
            <I n="Clock3" s={13} />
            {remain(x)}
          </span>
        </div>
        <h3>{x.title}</h3>
        <div className="meta">
          <I n="MapPin" s={14} />
          {currentTerms(x).place}
        </div>
        <div className="price">
          {money(x.price)}
          <small>/인</small>
          <span className="count">
            <I n="UsersRound" s={14} />
            {x.npc && x.stage === 'open' ? 1 : x.members.length}/{x.cap}
          </span>
        </div>
      </button>
      <Like x={x} />
    </article>
  )
}
function Row({ x, hint }) {
  const food = x.kind === 'food'
  const deal = currentTerms(x)
  return (
    <article className="row">
      <button onClick={() => go('detail/' + x.id)}>
        <Picture x={x} />
        <div className="grow">
          <div className="meta">
            {x.npcLender ? <span className="lend-tag">{x.lend ? '빌려드려요 · NPC' : 'NPC 체험'}</span> :
              !food && !hint && <span className={x.lend ? 'lend-tag' : 'want-tag'}>{x.lend ? '빌려드려요' : '구해요'}</span>}
            {hint || (
              <>
                {deal.place} · {x.lend ? status(x) : date(deal.at)}
              </>
            )}
          </div>
          <h3>{x.title}</h3>
          <div className="price">
            {food || (!deal.price && x.lend) ? '' : <small>{priceLabel(x)}</small>}
            {x.lend && !deal.price ? '무료' : money(deal.price)}
            {food && <small>/인</small>}
            <span className="count" data-tone={hint || food ? statusTone(x) : undefined}>
              {hint ? status(x) : food ? remain(x) : x.category}
            </span>
          </div>
        </div>
      </button>
      <Like x={x} />
    </article>
  )
}
function Browse() {
  const { page, posts, me, session, route, browseIds, hasMorePosts } = useApp(),
    [q, setQ] = useScreenValue('query', ''),
    [side, setSide] = useScreenValue('direction', 'all'),
    [cat, setC] = useScreenValue('category', '전체'),
    [pickerOpen, setPickerOpen] = use(false),
    categoryButton = ref(),
    [sort, setS] = useScreenValue('sort', 'new'),
    [count, extend] = useScreenValue('rowCount', 24),
    [only, toggle] = useScreenValue('open', page !== 'likes'),
    [kind, setK] = useScreenValue('kind', ['food', 'rent'].includes(page) ? page : 'all')
  const initialKind = ['food', 'rent'].includes(page) ? page : 'all'
  effect(() => {
    if (page !== 'likes') window.ericaWeb?.setBrowse?.(route, {sort, count, only, recent:[...session.viewed]})
  }, [route, sort, count, only])
  const pageIds = browseIds && new Set(browseIds)
  const filtered = q.trim() || side !== 'all' || cat !== '전체' || kind !== initialKind || only !== (page !== 'likes')
  function resetSearch() {
    setQ('')
    setSide('all')
    setC('전체')
    setK(initialKind)
    toggle(page !== 'likes')
    setS('new')
  }
  const list = posts.filter(
    (p) =>
      (!pageIds || p.npc || pageIds.has(p.id)) && !p.booking && !p.paused &&
      (side === 'all' || Boolean(p.lend) === (side === 'lend')) &&
      (page !== 'likes' || me.likes.includes(p.id)) &&
      (!only || (p.stage === 'open' && left(p) > 0)) &&
      !p.deleted &&
      !me?.blocked.includes(p.host) &&
      (kind === 'all' || p.kind === kind) &&
      (cat === '전체' || p.category === cat) &&
      matchesQuery(q, [p.title, p.place, p.items, p.body, p.category, p.tags, currentTerms(p).place, currentTerms(p).items, p.npcName].filter(Boolean)),
  )
  list.sort((a, b) =>
    sort === 'new' ? b.created - a.created : sort === 'time' ? a.at - b.at : currentTerms(a).price - currentTerms(b).price,
  )
  return (
    <>
      {cats[kind] && <aside className="category-panel" aria-label="카테고리">
        <h2>카테고리</h2>
        {['전체', ...cats[kind]].map(name =>
          <button type="button" key={name} aria-pressed={cat === name} onClick={() => setC(name)}>
            <I n={categoryCatalog[kind][name]?.icon || categoryIcons[name]} s={18} />
            {name}
          </button>)}
      </aside>}
      <div className="browse-search">
        <div className="search">
          <I n="Search" s={20} />
          <input
            placeholder="음식, 물건, 장소 검색"
            aria-label="음식, 물건, 장소 검색"
            enterKeyHint="search"
            type="search"
            autoFocus={page === 'search' && !q && !session.positions.has(page)}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                rememberRecent(session.recent, q.trim())
                e.currentTarget.blur()
              }
            }}
          />
        </div>
        {cats[kind] && (
          <button type="button" ref={categoryButton} className="category-toggle"
            aria-label="카테고리 모두 보기" aria-haspopup="dialog" aria-expanded={pickerOpen}
            data-active={cat !== '전체'} onClick={() => setPickerOpen(true)}>
            <I n="LayoutGrid" s={21} />
          </button>
        )}
      </div>
      {pickerOpen && <CategoryPicker kind={kind} value={cat} close={() => setPickerOpen(false)}
        choose={name => { setC(name); setPickerOpen(false) }} />}
      {page === 'search' && !filtered && <SearchHistory search={setQ}/>}
      {['search', 'likes'].includes(page) && (
        <Tabs
          choices={{ all: '전체', food: '반띵', rent: '대여' }}
          value={kind}
          set={(k) => {
            setK(k)
            setC('전체')
          }}
        />
      )}
      {page === 'rent' && <Tabs choices={{ all:'전체', lend:'빌려드려요', want:'구해요' }} value={side} set={setSide} />}
      <div className="heading filters">
        <label className="flex">
          <input type="checkbox" checked={only} onChange={() => toggle(!only)} />
          모집 중만
        </label>
        {cat !== '전체' && (
          <button type="button" className="category-clear" aria-label={cat + ' 카테고리 해제'}
            onClick={() => { setC('전체'); categoryButton.current?.focus({ preventScroll: true }) }}>
            <span>{cat}<I n="X" s={14} /></span>
          </button>
        )}
        <Dropdown
          compact label="정렬" value={sort} onChange={setS}
          options={[['new', '최신순'], ['time', '마감순'], ['price', '낮은 가격순']]}
        />
      </div>
      <BrowseRows list={list} query={q} session={session} count={count} extend={extend} remote={hasMorePosts} />
      {!list.length && !hasMorePosts && (
        <Empty
          icon="Search"
          title={page === 'likes' && !filtered ? '찜한 글이 없어요' : '검색 결과가 없어요'}
          sub={filtered ? <button className="accent reset-search" onClick={resetSearch}>검색어와 필터 초기화</button>
            : page === 'likes' ? <button className="accent reset-search" onClick={() => go('home')}>글 둘러보기</button>
              : only && <button className="accent reset-search" onClick={() => toggle(false)}>마감된 글도 보기</button>}
        />
      )}
    </>
  )
}
function Tabs({ choices, value, set }) {
  return (
    <div className="tabs">
      {Object.entries(choices).map(([k, v]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          className={value === k ? 'selected' : ''}
          onClick={() => set(k)}
        >
          {v}
        </button>
      ))}
    </div>
  )
}

// Keep the user's scroll position when returning to an expanded list.
// Filtering and sorting always operate on the whole local result set.
function BrowseRows({ list, query, session, count, extend, remote }) {
  const more = ref()
  const hasMore = list.length > count || (remote && list.length === count)
  effect(() => {
    if (!hasMore || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) extend(count + 24)
    }, { rootMargin: '400px' })
    observer.observe(more.current)
    return () => observer.disconnect()
  }, [hasMore, count])
  return (
    <div className="rows" onClickCapture={e => {
      if (e.target.closest('.row > button:first-child')) rememberRecent(session.recent, query.trim())
    }}>
      {list.slice(0, count).map(x => (
        <Row key={x.id} x={x}
          hint={x.stage !== 'open' || left(x) < 1 ? x.place + ' · ' + date(x.at) : null} />
      ))}
      {(hasMore || remote) && <button type="button" ref={more} className="line accent" onClick={() => extend(count + 24)}>
        {list.length ? '더 보기' : '다음 글에서 계속 찾기'}
      </button>}
    </div>
  )
}
