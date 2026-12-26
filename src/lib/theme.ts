// Dark is the normal look. The choice is only about looks, so it lives in localStorage,
// which can be read before the first frame is drawn.

export type Look = 'dark' | 'light' | 'auto'
const KEY = 'look'

export function getLook(): Look {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'auto' ? saved : 'dark'
  } catch {
    return 'dark'
  }
}

export function applyLook(look: Look = getLook()) {
  const light = look === 'light' || (look === 'auto' && matchMedia('(prefers-color-scheme: light)').matches)
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#dfe2e5' : '#0f1114')
  dispatchEvent(new Event('lookchange'))
}

export function setLook(look: Look) {
  try {
    localStorage.setItem(KEY, look)
  } catch {
    /* it still changes for now, it just won't be remembered */
  }
  applyLook(look)
}

export function watchLook() {
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyLook())
}
