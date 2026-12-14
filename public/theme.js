// Apply the saved preference before the first paint, while React and Babel load.
const ericaTheme = (() => {
  const key = 'erica.theme'
  const system = matchMedia('(prefers-color-scheme: dark)')
  const listeners = new Set()
  let choice
  try {
    choice = localStorage.getItem(key)
  } catch {
    // Keep the selection in memory when storage is unavailable.
  }
  function apply() {
    const dark = choice === 'dark' || (choice !== 'light' && system.matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]').content = dark ? '#12151c' : '#ffffff'
    listeners.forEach((notify) => notify())
  }
  apply()
  system.addEventListener('change', apply)
  addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) {
      choice = event.newValue
      apply()
    }
  })
  const current = () => document.documentElement.dataset.theme
  return {
    current,
    subscribe(notify) {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    toggle() {
      choice = current() === 'dark' ? 'light' : 'dark'
      apply()
      try {
        localStorage.setItem(key, choice)
      } catch {
        // The in-memory choice still applies to this tab.
      }
    },
  }
})()
