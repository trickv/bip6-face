// Defensive access to Zepp OS device modules. A named import of a function
// the firmware doesn't export fails the whole page module at load time
// (blank screen, status bar still up); namespace imports plus existence
// checks turn a missing API into a no-op instead.
import * as hmUI from '@zos/ui'
import * as display from '@zos/display'
import * as router from '@zos/router'
import * as zstorage from '@zos/storage'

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

// LocalStorage if the firmware has it, else an in-memory stand-in (the app
// then just loses its offline cache between launches).
function makeStorage() {
  try {
    if (typeof zstorage.LocalStorage === 'function') return new zstorage.LocalStorage()
  } catch (e) {}
  const m = {}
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
