// Background battery logger. A repeating alarm (armed by the page) wakes
// this service about every 15 minutes; it adds "unix_seconds,percent" to
// battery.csv and exits. Rules it lives by (Zepp OS App Service guide):
// a service may write files only while the screen is off or in always-on
// mode, so a run that lands while the screen is on records nothing (the
// system ignores the write and the old file stays intact); a single run is
// capped at 600 ms; timers are not available; exit() on every path.
// It rewrites the whole (small) file with writeFileSync, the call shipping
// apps use from alarm-woken services; the page trims the file after uploads.
import * as fs from '@zos/fs'
import { Battery } from '@zos/sensor'
import { exit } from '@zos/app-service'

const FILE = 'battery.csv'
const MAX_CHARS = 16 * 1024 // about 12 days; beyond that the oldest half goes

AppService({
  onInit() {
    try {
      let pct = -1 // -1 marks "battery read failed" (the page ignores such rows)
      try {
        pct = new Battery().getCurrent()
      } catch (e) {}
      let prev = ''
      try {
        const s = fs.readFileSync({ path: FILE, options: { encoding: 'utf8' } })
        if (typeof s === 'string') prev = s
      } catch (e) {}
      if (prev.length > MAX_CHARS) prev = prev.slice(prev.indexOf('\n', prev.length - MAX_CHARS / 2) + 1)
      fs.writeFileSync({
        path: FILE,
        data: prev + Math.floor(Date.now() / 1000) + ',' + pct + '\n',
        options: { encoding: 'utf8' }
      })
    } catch (e) {}
    try {
      exit()
    } catch (e) {}
  },
  onDestroy() {}
})
