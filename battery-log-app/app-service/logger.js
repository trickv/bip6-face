// Background logger: woken by a one-shot alarm, records the battery level,
// schedules the next wake-up, and exits. Each run re-arms the chain, so a
// missed wake-up only costs one sample.
import { Battery } from '@zos/sensor'
import { set } from '@zos/alarm'
import { exit } from '@zos/app-service'
import * as fs from '@zos/fs'
import { appendReading, readState, writeState } from '../utils/log'

// TEMPORARY: breadcrumbs to logger_trace.txt, to see how far a run gets
let trace = ''
function step(s) {
  trace += s + ' '
  try {
    fs.writeFileSync({ path: 'logger_trace.txt', data: trace, options: { encoding: 'utf8' } })
  } catch (e) {}
}

const INTERVAL_S = 15 * 60

AppService({
  onInit(param) {
    step('init@' + Math.floor(Date.now() / 1000) + ':' + (param || ''))
    const now = Math.floor(Date.now() / 1000)
    const patch = { lastRun: now, lastParam: param || '' }
    try {
      appendReading(now, new Battery().getCurrent())
      step('read')
    } catch (e) {
      step('readERR:' + e)
      patch.lastError = 'read: ' + e
    }
    try {
      const id = set({ url: 'app-service/logger', delay: INTERVAL_S, store: true, param: 'alarm' })
      patch.alarmId = id
      step('alarm#' + id)
      if (!id) patch.lastError = 'alarm.set returned 0'
    } catch (e) {
      patch.lastError = 'alarm: ' + e
    }
    try {
      patch.runs = (readState().runs || 0) + 1
      writeState(patch)
      step('state')
    } catch (e) {
      step('stateERR:' + e)
    }
    try {
      exit()
    } catch (e) {}
  },

  onDestroy() {}
})
