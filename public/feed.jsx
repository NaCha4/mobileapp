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
  const { posts, me, u, guard } = useApp()
  const open = posts.filter((p) => p.stage === 'open' && left(p) > 0 && !me?.blocked.includes(p.host))
  const foods = open.filter((p) => p.kind === 'food').sort((a, b) => a.at - b.at),
    rent = open.filter((p) => p.kind === 'rent')
  const active = posts.filter((p) => p.members.includes(u) && !ended(p))
  const priority = priorityDeals(active, u)[0]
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
      <Section title="곧 마감되는 반띵" link="food">
        <div className="rail">
          {foods.slice(0, 6).map((x) => (
            <Food key={x.id} x={x} />
          ))}
        </div>
        {!foods.length && (
          <Empty title="지금 모집 중인 파티가 없어요"><button className="accent reset-search" onClick={() => guard(() => go('new/food'))}>첫 파티 만들기</button></Empty>
        )}
      </Section>
      <Section title="이런 물건 구해요" link="rent">
        <div className="rows">
          {rent.slice(0, 4).map((x) => (
            <Row key={x.id} x={x} />
          ))}
        </div>
        {!rent.length && <Empty title="지금 올라온 대여 요청이 없어요"><button className="accent reset-search" onClick={() => guard(() => go('new/rent'))}>필요한 물건 구하기</button></Empty>}
      </Section>
    </>
  )
}
function Picture({ x }) {
  const icon = categoryCatalog[x.kind]?.[x.category]?.icon || x.photo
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
          <span className="clock">
            <I n="Clock3" s={13} />
            {remain(x)}
          </span>
        </div>
        <h3>{x.title}</h3>
        <div className="meta">
          <I n="MapPin" s={14} />
          {x.place}
        </div>
        <div className="price">
          {money(x.price)}
          <small>/인</small>
          <span className="count">
            <I n="UsersRound" s={14} />
            {x.members.length}/{x.cap}
          </span>
        </div>
      </button>
      <Like x={x} />
    </article>
  )
}
function Row({ x, hint }) {
  const food = x.kind === 'food'
  return (
    <article className="row">
      <button onClick={() => go('detail/' + x.id)}>
        <Picture x={x} />
        <div className="grow">
          <div className="meta">
            {hint || (
              <>
                {x.place} · {date(x.at)}
              </>
            )}
          </div>
          <h3>{x.title}</h3>
          <div className="price">
            {food ? '' : <small>대여료</small>}
            {money(x.price)}
            {food && <small>/인</small>}
            <span className="count">{hint ? status(x) : food ? remain(x) : x.category}</span>
          </div>
        </div>
      </button>
      <Like x={x} />
    </article>
  )
}
function Browse() {
  const { page, posts, me, session } = useApp(),
    [q, setQ] = useScreenValue('query', ''),
    [cat, setC] = useScreenValue('category', '전체'),
    [sort, setS] = useScreenValue('sort', 'new'),
    [only, toggle] = useScreenValue('open', page !== 'likes'),
    [kind, setK] = useScreenValue('kind', ['food', 'rent'].includes(page) ? page : 'all')
  const initialKind = ['food', 'rent'].includes(page) ? page : 'all'
  const filtered = q.trim() || cat !== '전체' || kind !== initialKind || only !== (page !== 'likes')
  function resetSearch() {
    setQ('')
    setC('전체')
    setK(initialKind)
    toggle(page !== 'likes')
    setS('new')
  }
  const list = posts.filter(
    (p) =>
      (page !== 'likes' || me.likes.includes(p.id)) &&
      (!only || (p.stage === 'open' && left(p) > 0)) &&
      !p.deleted &&
      !me?.blocked.includes(p.host) &&
      (kind === 'all' || p.kind === kind) &&
      (cat === '전체' || p.category === cat) &&
      matchesQuery(q, [p.title, p.place, p.items, p.body, p.category]),
  )
  list.sort((a, b) =>
    sort === 'new' ? b.created - a.created : sort === 'time' ? a.at - b.at : a.price - b.price,
  )
  return (
    <>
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
      {cats[kind] && <CategoryBar key={kind} kind={kind} value={cat} set={setC} />}
      <div className="heading filters">
        <label className="flex">
          <input type="checkbox" checked={only} onChange={() => toggle(!only)} />
          모집 중만
        </label>
        <Dropdown
          compact label="정렬" value={sort} onChange={setS}
          options={[['new', '최신순'], ['time', '마감순'], ['price', '낮은 가격순']]}
        />
      </div>
      <BrowseRows list={list} query={q} session={session} />
      {!list.length && (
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
function CategoryBar({ kind, value, set }) {
  const [expanded, expand] = use(false)
  const [pages, setPages] = use(() => [['전체', ...cats[kind]]])
  const row = ref()
  React.useLayoutEffect(() => {
    const strip = row.current
    const names = ['전체', ...cats[kind]]
    function fit() {
      // Let flexbox determine line breaks using the rendered Korean labels.
      strip.classList.add('measuring')
      const groups = []
      let top
      for (const [index, button] of strip.querySelectorAll('button').entries()) {
        if (button.offsetTop !== top) {
          top = button.offsetTop
          groups.push([])
        }
        groups.at(-1).push(names[index])
      }
      strip.classList.remove('measuring')
      // Measuring resets horizontal scroll even if the same labels still fit.
      setPages(groups)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(strip)
    document.fonts.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', fit)
    }
  }, [kind, value])
  React.useLayoutEffect(() => {
    if (expanded) return
    const page = row.current.querySelector('.selected')?.parentElement
    if (page) row.current.scrollLeft = page.offsetLeft
  }, [expanded, value, pages])
  return (
    <div className="category-bar" role="group" aria-label="카테고리 필터">
      <div className="tabs" ref={row}>
        {pages.map(names => (
          <div className="category-page" key={names[0]}>
            {names.map(name => (
              <button key={name} type="button" aria-pressed={value === name}
                className={value === name ? 'selected' : ''} onClick={() => set(name)}>
                {name}
              </button>
            ))}
          </div>
        ))}
      </div>
      <button type="button" className="category-toggle" aria-expanded={expanded} aria-haspopup="dialog"
        aria-label="카테고리 모두 보기" onClick={() => expand(true)}>
        <I n="LayoutGrid" s={19} />
      </button>
      {expanded && <CategoryPicker kind={kind} value={value} close={() => expand(false)}
        choose={name => { set(name); expand(false) }} />}
    </div>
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
function BrowseRows({ list, query, session }) {
  const [count, extend] = useScreenValue('rowCount', 24)
  const more = ref()
  const hasMore = list.length > count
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
      {hasMore && <button type="button" ref={more} className="line accent" onClick={() => extend(count + 24)}>
        더 보기
      </button>}
    </div>
  )
}
