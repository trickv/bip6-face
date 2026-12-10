// TEMPORARY probe d: writes probe_d.txt when its onInit runs.
import * as fs from '@zos/fs'
import { exit } from '@zos/app-service'

AppService({
  onInit(param) {
    let mark = 'ran ' + Math.floor(Date.now() / 1000)
    try {
    mark += ' exit=' + typeof exit
    } catch (e) {
      mark += ' threw ' + e
    }
    fs.writeFileSync({ path: 'probe_d.txt', data: mark, options: { encoding: 'utf8' } })
  },
  onDestroy() {}
})
