// TEMPORARY probe: what can a background service persist and reach?
// Runs when an alarm wakes it with the app closed (param r1, r2, r3; the
// Diag page arms all three) or when the Diag page starts it (param s1).
// Reports through watch notifications, the one channel proven to work.
import { notify } from '@zos/notification'
import * as fs from '@zos/fs'
import { LocalStorage } from '@zos/storage'
import { exit } from '@zos/app-service'

function short(e) {
  return ('' + ((e && e.message) || e)).slice(0, 20)
}
function hm() {
  const t = new Date()
  return t.getHours() + ':' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes()
}
function say(title, content) {
  try {
    notify({ title: title, content: content, actions: [] })
  } catch (e) {}
}
function bytes(s) {
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255
  return b.buffer
}

AppService({
  onInit(param) {
    const run = param || '?'
    const mark = run + '@' + hm()
    const r = []
    // a file: what did an earlier run leave, can we overwrite it, does it read back
    try {
      let prev = ''
      try {
        prev = fs.readFileSync({ path: 'svc.txt', options: { encoding: 'utf8' } }) || ''
      } catch (e) {}
      fs.writeFileSync({ path: 'svc.txt', data: mark, options: { encoding: 'utf8' } })
      const back = fs.readFileSync({ path: 'svc.txt', options: { encoding: 'utf8' } })
      r.push('W:' + (back === mark ? 'ok' : 'no') + ' prev=' + (prev ? ('' + prev).slice(0, 8) : '-'))
    } catch (e) {
      r.push('W:' + short(e))
    }
    // low-level append
    try {
      const fd = fs.openSync({ path: 'svc2.txt', flag: fs.O_WRONLY | fs.O_CREAT | fs.O_APPEND })
      let n = '-'
      if (fd >= 0) {
        n = fs.writeSync({ fd: fd, buffer: bytes(mark + '\n') })
        fs.closeSync({ fd: fd })
      }
      r.push('fd' + fd + ',n' + n)
    } catch (e) {
      r.push('fd:' + short(e))
    }
    // LocalStorage counter: above 1 on a later run means it survived between runs
    try {
      const store = new LocalStorage()
      const n = (Number(store.getItem('n', 0)) || 0) + 1
      store.setItem('n', n)
      store.setItem('last', mark)
      r.push('LS=' + n)
    } catch (e) {
      r.push('LS:' + short(e))
    }
    // the app instance and ZML messaging, the way a page gets them
    let messaging = null
    try {
      const app = getApp()
      const g = app && app._options && app._options.globalData
      messaging = g && g.messaging
      r.push('app=' + (app ? 'y' : 'n') + ' msg=' + (messaging && typeof messaging.request === 'function' ? 'y' : 'n'))
    } catch (e) {
      r.push('app:' + short(e))
    }
    say('Probe ' + mark, r.join(' '))
    // a round trip to the phone, like a page's request
    let done = false
    const finish = (text) => {
      if (done) return
      done = true
      say('Probe ' + run + ' ping', text)
      try {
        exit()
      } catch (e) {}
    }
    if (!messaging || typeof messaging.request !== 'function') return finish('no messaging object')
    const t0 = Date.now()
    try {
      messaging
        .request({ method: 'PING' }, { timeout: 10000 })
        .then((res) => finish('ok in ' + (Date.now() - t0) + ' ms' + (res && res.now ? '' : ' (odd reply)')))
        .catch((e) => finish('ERR ' + short(e)))
    } catch (e) {
      finish('threw ' + short(e))
    }
    try {
      setTimeout(() => finish('no reply in 15 s'), 15000)
    } catch (e) {}
  },
  onDestroy() {}
})
