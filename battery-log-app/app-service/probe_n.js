// TEMPORARY probe: posts a watch notification first (a channel that doesn't
// depend on file writes), then writes probe_n.txt, then exits.
import { notify } from '@zos/notification'
import * as fs from '@zos/fs'
import { exit } from '@zos/app-service'

AppService({
  onInit(param) {
    const t = new Date()
    const hm = t.getHours() + ':' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes()
    let id = 'n/a'
    try {
      id = notify({ title: 'Battery probe ran', content: 'via ' + (param || '?') + ' at ' + hm, actions: [] })
    } catch (e) {
      id = 'threw ' + e
    }
    try {
      fs.writeFileSync({ path: 'probe_n.txt', data: (param || '?') + ' ' + hm + ' notify=' + id, options: { encoding: 'utf8' } })
    } catch (e) {}
    try {
      exit()
    } catch (e) {}
  },
  onDestroy() {}
})
