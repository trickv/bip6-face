// TEMPORARY probe: what can a background service persist? Runs when an
// alarm wakes it with the app closed (param r1, r2; armed from the Diag
// page) or when the Diag page starts it with the screen on (param now).
// Reports through a watch notification, the one channel proven to work.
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
    // is the app instance (and ZML's messaging object) present in this context
    try {
      const app = getApp()
      const g = app && app._options && app._options.globalData
      r.push('app=' + (app ? 'y' : 'n') + ' msg=' + (g && g.messaging ? 'y' : 'n'))
    } catch (e) {
      r.push('app:' + short(e))
    }
    try {
      notify({ title: 'Probe ' + mark, content: r.join(' '), actions: [] })
    } catch (e) {}
    try {
      exit()
    } catch (e) {}
  },
  onDestroy() {}
})
