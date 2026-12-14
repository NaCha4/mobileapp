// JSX is transformed in the browser by Babel Standalone.
async function boot() {
  // Pages caches static assets. Keep JSX and the Firebase adapter on the same release.
  const version = location.hostname === 'nacha4.github.io' ? new URL(document.currentScript.src).search : ''
  const sources = await Promise.all(
    ['core', 'feed', 'chat', 'banks', 'ai', 'trade', 'app'].map(async (name) => {
      const r = await fetch('./' + name + '.jsx' + version, { cache: 'no-cache' })
      if (!r.ok) throw Error(name)
      return r.text()
    }),
  )
  if (!window.legacyAPI) window.ericaWeb = await import('./firebase-web.js' + version)
  const script = document.createElement('script')
  script.textContent = Babel.transform(sources.join('\n'), {
    presets: ['react'],
    filename: 'erica.jsx',
  }).code
  document.body.append(script)
}
boot().catch((e) => {
  console.error(e.name)
  document.getElementById('launch')?.remove()
  document.getElementById('root').className = 'loading'
  document.getElementById('root').textContent = '앱을 불러오지 못했어요. 새로고침해 주세요.'
})
