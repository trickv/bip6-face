// Diagnostics (read-only): the background logger's state and the watch
// face's log, as this app sees them.
import * as hmUI from '@zos/ui'
import * as fs from '@zos/fs'
import * as alarm from '@zos/alarm'
import * as service from '@zos/app-service'

const FACE_LOG = '../../../js_watchfaces/data/017EB37D/battery.csv'

function size(path) {
  try {
    const st = fs.statSync({ path: path })
    return st ? st.size : -1
  } catch (e) {
    return -2
  }
}
function readTxt(path) {
  try {
    const s = fs.readFileSync({ path: path, options: { encoding: 'utf8' } })
    return typeof s === 'string' && s ? s : ''
  } catch (e) {
    return ''
  }
}
function describe(path) {
  const lines = readTxt(path).split('\n').filter(Boolean)
  return size(path) + 'B, ' + lines.length + ' lines' + (lines.length ? ', last ' + lines[lines.length - 1] : '')
}

Page({
  build() {
    try {
      hmUI.setStatusBarVisible(false)
    } catch (e) {}
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 10, w: 390, h: 32, text: 'Diag', text_size: 22, color: 0x5fb4ff, align_h: hmUI.align.CENTER_H
    })
    const out = []
    out.push('bg log: ' + describe('battery.csv'))
    let pending = []
    try {
      pending = alarm.getAllAlarms() || []
    } catch (e) {}
    const aid = Number(readTxt('alarm.txt')) || 0
    out.push('logger alarm #' + aid + (pending.indexOf(aid) >= 0 ? ' pending' : ' NOT pending') + ' (alarms: ' + pending.length + ')')
    try {
      const running = service.getAllAppServices() || []
      out.push('services running: ' + (running.length ? running.join(', ') : 'none'))
    } catch (e) {
      out.push('services: ' + e)
    }
    out.push('face log: ' + describe(FACE_LOG))
    out.push('sent up to: ' + (readTxt('sent.txt') || '-') + ' | face: ' + (readTxt('sent_face.txt') || '-'))
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 24, y: 52, w: 342, h: 380, text: out.join('\n'), text_size: 18, color: 0xc8ced6, text_style: hmUI.text_style.WRAP
    })
  }
})
