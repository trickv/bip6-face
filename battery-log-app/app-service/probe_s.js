// TEMPORARY storage probe: tries every way of saving from the background,
// reads each back itself, and reports all results in a notification.
import { notify } from '@zos/notification'
import * as fs from '@zos/fs'
import { LocalStorage } from '@zos/storage'
import { exit } from '@zos/app-service'

const APP_ID = 25080706

function bytes(s) {
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255
  return b.buffer
}
function short(e) {
  return ('' + e).slice(0, 18)
}

AppService({
  onInit(param) {
    const t = new Date()
    const mark = (param || '?') + '@' + t.getHours() + ':' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes()
    const r = []
    // A: writeFileSync, read back
    try {
      fs.writeFileSync({ path: 's_a.txt', data: mark, options: { encoding: 'utf8' } })
      const back = fs.readFileSync({ path: 's_a.txt', options: { encoding: 'utf8' } })
      r.push('A:' + (back === mark ? 'ok' : 'rb?' + typeof back))
    } catch (e) {
      r.push('A:' + short(e))
    }
    // B: openSync/writeSync
    try {
      const fd = fs.openSync({ path: 's_b.txt', flag: fs.O_RDWR | fs.O_CREAT | fs.O_TRUNC })
      const n = fs.writeSync({ fd: fd, buffer: bytes(mark) })
      fs.closeSync({ fd: fd })
      r.push('B:fd' + fd + ',n' + n)
    } catch (e) {
      r.push('B:' + short(e))
    }
    // C: the same with an explicit appId
    try {
      const fd = fs.openSync({ path: 's_c.txt', flag: fs.O_RDWR | fs.O_CREAT | fs.O_TRUNC, options: { appId: APP_ID } })
      const n = fs.writeSync({ fd: fd, buffer: bytes(mark) })
      fs.closeSync({ fd: fd })
      r.push('C:fd' + fd + ',n' + n)
    } catch (e) {
      r.push('C:' + short(e))
    }
    // D: can the service see a file the page wrote?
    try {
      const pw = fs.readFileSync({ path: 'pw.txt', options: { encoding: 'utf8' } })
      r.push('D:' + (pw ? 'seen' : 'none'))
    } catch (e) {
      r.push('D:' + short(e))
    }
    // E: LocalStorage
    try {
      const ls = new LocalStorage()
      ls.setItem('probe', mark)
      r.push('E:' + (ls.getItem('probe', '') === mark ? 'ok' : 'rb?'))
    } catch (e) {
      r.push('E:' + short(e))
    }
    try {
      notify({ title: 'Storage probe ' + mark, content: r.join(' '), actions: [] })
    } catch (e) {}
    try {
      exit()
    } catch (e) {}
  },
  onDestroy() {}
})
