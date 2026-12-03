// Defensive access to Zepp OS device modules. A named import of a function
// the firmware doesn't export fails the whole page module at load time
// (blank screen, status bar still up); namespace imports plus existence
// checks turn a missing API into a no-op instead.
//
// @zos/storage is deliberately not used: importing it blanks the page on
// the Bip 6 (diagnosed 2026-12-03 with the probe pages).
import * as hmUI from '@zos/ui'
import * as display from '@zos/display'
import * as router from '@zos/router'

export function dcall(name, arg) {
  try {
    const fn = display[name]
    if (typeof fn === 'function') return fn(arg)
  } catch (e) {}
  return null
}

export function go(url) {
  if (typeof router.replace === 'function') router.replace({ url: url })
  else if (typeof router.push === 'function') router.push({ url: url })
}

// Key-value store shared by the pages for as long as the app is open,
// kept on the app's globalData. Persistence across launches lives on the
// phone (side service settingsStorage); see app-side/index.js.
function makeStorage() {
  let m = null
  try {
    const g = getApp()._options.globalData
    m = g.lcStore || (g.lcStore = {})
  } catch (e) {
    m = {}
  }
  return {
    getItem: (k, d) => (k in m ? m[k] : d),
    setItem: (k, v) => {
      m[k] = v
    },
    removeItem: (k) => {
      delete m[k]
    }
  }
}
export const storage = makeStorage()

export function errText(where, e) {
  const msg = e && e.message ? e.name + ': ' + e.message : String(e)
  const stack = e && e.stack ? String(e.stack).split('\n').slice(0, 4).join('\n') : ''
  return where + '\n' + msg + '\n' + stack
}

// Full-screen red error, so a crash shows up on the watch instead of a
// blank page (the bridge doesn't reliably forward app logs).
export function showError(where, e) {
  try {
    hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: 390, h: 450, color: 0x000000 })
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 30, y: 40, w: 330, h: 380,
      text: errText(where, e), text_size: 22, color: 0xff5050,
      text_style: hmUI.text_style.WRAP
    })
  } catch (e2) {}
}
