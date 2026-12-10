// TEMPORARY probe c: writes probe_c.txt when its onInit runs.
import * as fs from '@zos/fs'
import { getAllAlarms } from '@zos/alarm'

AppService({
  onInit(param) {
    let mark = 'ran ' + Math.floor(Date.now() / 1000)
    try {
    mark += ' alarms=' + (getAllAlarms() || []).length
    } catch (e) {
      mark += ' threw ' + e
    }
    fs.writeFileSync({ path: 'probe_c.txt', data: mark, options: { encoding: 'utf8' } })
  },
  onDestroy() {}
})
