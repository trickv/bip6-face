// TEMPORARY probe b: writes probe_b.txt when its onInit runs.
import * as fs from '@zos/fs'
import { Battery } from '@zos/sensor'

AppService({
  onInit(param) {
    let mark = 'ran ' + Math.floor(Date.now() / 1000)
    try {
    mark += ' pct=' + new Battery().getCurrent()
    } catch (e) {
      mark += ' threw ' + e
    }
    fs.writeFileSync({ path: 'probe_b.txt', data: mark, options: { encoding: 'utf8' } })
  },
  onDestroy() {}
})
