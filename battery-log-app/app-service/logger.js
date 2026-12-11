// Background battery logger. A repeating alarm (armed by the page) wakes
// this service about every 15 minutes; it appends "unix_seconds,percent" to
// battery.csv and exits. Rules it lives by (Zepp OS App Service guide):
// a service may write files only while the screen is off or in always-on
// mode, so a run that lands while the screen is on records nothing; a
// single run is capped at 600 ms, so it appends instead of rewriting the
// file; timers are not available; and it must call exit() on every path.
import * as fs from '@zos/fs'
import { Battery } from '@zos/sensor'
import { exit } from '@zos/app-service'

const FILE = 'battery.csv'
const MAX_BYTES = 64 * 1024 // about five weeks; the page trims it after uploads

function bytes(s) {
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255
  return b.buffer
}

AppService({
  onInit() {
    try {
      const line = Math.floor(Date.now() / 1000) + ',' + new Battery().getCurrent() + '\n'
      const st = fs.statSync({ path: FILE })
      const size = st && st.size ? st.size : 0
      if (size < MAX_BYTES) {
        const fd = fs.openSync({ path: FILE, flag: fs.O_WRONLY | fs.O_CREAT | fs.O_APPEND })
        if (fd >= 0) {
          // O_APPEND and an explicit end-of-file position, whichever the firmware honours
          fs.writeSync({ fd: fd, buffer: bytes(line), options: { position: size }, position: size })
          fs.closeSync({ fd: fd })
        }
      }
    } catch (e) {}
    try {
      exit()
    } catch (e) {}
  },
  onDestroy() {}
})
