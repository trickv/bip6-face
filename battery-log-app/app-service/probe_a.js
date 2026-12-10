// TEMPORARY probe a: writes probe_a.txt when its onInit runs.
import * as fs from '@zos/fs'


AppService({
  onInit(param) {
    let mark = 'ran ' + Math.floor(Date.now() / 1000)
    try {

    } catch (e) {
      mark += ' threw ' + e
    }
    fs.writeFileSync({ path: 'probe_a.txt', data: mark, options: { encoding: 'utf8' } })
  },
  onDestroy() {}
})
