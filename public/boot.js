// Start fetching while the deferred React and Babel scripts are still downloading.
const loadViews = (() => {
  const version = location.protocol === 'https:' ? new URL(document.currentScript.src).search : ''
  const pending = new Map()
  const ready = new Set()
  const shared = ['common', 'ux', 'feed']
  const libraries = new Promise(resolve => {
    if (window.Babel && window.ReactDOM && document.body) resolve()
    else document.addEventListener('DOMContentLoaded', resolve, { once: true })
  })
  async function source(name) {
    const r = await fetch('./' + name + '.jsx' + version)
    if (!r.ok) throw Error(name)
    return r.text()
  }
  function render(jsx, name) {
    const script = document.createElement('script')
    script.textContent = Babel.transform(jsx, {
      presets: ['react'], comments: false, filename: name + '.jsx',
    }).code
    document.body.append(script)
    script.remove()
  }
  function load(name) {
    if (!pending.has(name)) {
      const task = source(name).then(jsx => {
        render(jsx, name)
        ready.add(name)
      }).catch(error => {
        pending.delete(name)
        throw error
      })
      pending.set(name, task)
    }
    return pending.get(name)
  }
  async function boot() {
    const preview = new URLSearchParams(location.search).get('demo') === '1'
    const data = preview ? import('./preview.js' + version)
      : window.legacyAPI ? null : import('./firebase-web.js' + version)
    const entry = Promise.all([source('core'), source('login'), libraries])
      .then(([core, login]) => render(core + '\n' + login, 'entry'))
    const [adapter] = await Promise.all([data, entry])
    if (adapter) {
      window.ericaWeb = adapter
      adapter.sessionReady.then(signedIn => {
        if (signedIn) Promise.allSettled(shared.map(load))
      }, () => {})
    }
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App))
  }
  boot().catch(async e => {
    await libraries
    console.error(e.name)
    document.getElementById('launch')?.remove()
    document.getElementById('root').className = 'loading'
    document.getElementById('root').textContent = '앱을 불러오지 못했어요. 새로고침해 주세요.'
  })
  return { load, ready, shared }
})()
