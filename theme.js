(() => {
  let chosen = null
  try {
    chosen = localStorage.getItem('photo-compare:theme')
  } catch {
    chosen = null
  }
  const isDark = chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', isDark)
})()
