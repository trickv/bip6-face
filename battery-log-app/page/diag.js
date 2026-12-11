// TEMPORARY diagnostics. (1) Can this app reach the battery log the watch
// face writes? (2) What can a background service persist and reach, as
// reported by app-service/probe.js through notifications and as seen here.
import * as hmUI from '@zos/ui'
import * as fs from '@zos/fs'
import * as alarm from '@zos/alarm'
import * as service from '@zos/app-service'
import { LocalStorage } from '@zos/storage'

const FACE_APP_ID = 25080701
const HEXES = ['017EB37D', '017eb37d', '17EB37D', '17eb37d', '25080701']
const ROOTS = ['../../../js_watchfaces/data/', '../../js_watchfaces/data/', '../../../../js_watchfaces/data/', '../../../js_watchfaces/', '../../js_watchfaces/', '../']
const SERVICE = 'app-service/probe'

function short(e) {
  return ('' + ((e && e.message) || e)).slice(0, 26)
}
function ls(path) {
  try {
    const a = fs.readdirSync({ path: path })
    if (!a) return 'undef'
    return a.length + ':' + a.slice(0, 5).map((n) => ('' + n).slice(0, 12)).join(',')
  } catch (e) {
    return 'ERR ' + short(e)
  }
}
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

Page({
  build() {
    try {
      hmUI.setStatusBarVisible(false)
    } catch (e) {}
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 8, w: 390, h: 30, text: 'Diag', text_size: 22, color: 0x5fb4ff, align_h: hmUI.align.CENTER_H
    })
    const button = (x, label, fn) =>
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: x, y: 42, w: 150, h: 48, radius: 12, text: label, text_size: 20, color: 0xffffff,
        normal_color: 0x1d2a3a, press_color: 0x2d4a6a, click_func: fn
      })
    button(40, 'Arm 2 min', () => this.arm())
    button(200, 'Start now', () => this.startNow())
    this.wStatus = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 24, y: 94, w: 342, h: 44, text: '', text_size: 16, color: 0xffb340, text_style: hmUI.text_style.WRAP
    })
    this.wReport = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 24, y: 140, w: 342, h: 520, text: '', text_size: 16, color: 0xc8ced6, text_style: hmUI.text_style.WRAP
    })
    this.report()
  },

  status(msg) {
    try {
      this.wStatus.setProperty(hmUI.prop.TEXT, msg)
    } catch (e) {}
  },

  report() {
    const out = []
    // 1. the watch face's log through the appId option
    try {
      const fd = fs.openSync({ path: 'battery.csv', flag: fs.O_RDONLY, options: { appId: FACE_APP_ID } })
      out.push('face via appId: fd ' + fd)
      if (fd >= 0) fs.closeSync({ fd: fd })
    } catch (e) {
      out.push('face via appId: ' + short(e))
    }
    // 2. the same file through relative paths
    let found = ''
    for (let i = 0; i < ROOTS.length && !found; i++) {
      for (let j = 0; j < HEXES.length && !found; j++) {
        const p = ROOTS[i] + HEXES[j] + '/battery.csv'
        const s = size(p)
        if (s >= 0) found = p + ' ' + s + 'B'
      }
    }
    out.push('face via path: ' + (found || 'not found'))
    // 3. what the probe service left behind, as this page sees it
    out.push('svc.txt: ' + (readTxt('svc.txt') || '-') + ' | svc2 ' + size('svc2.txt') + 'B')
    try {
      const store = new LocalStorage()
      out.push('LS n=' + store.getItem('n', '-') + ' last=' + store.getItem('last', '-'))
    } catch (e) {
      out.push('LS ' + short(e))
    }
    try {
      out.push('alarms ' + (alarm.getAllAlarms() || []).length + ' services ' + (service.getAllAppServices() || []).length)
    } catch (e) {
      out.push('alarms/services ' + short(e))
    }
    // 4. directory layout
    ;['', '..', '../..', '../../..', '../../../js_watchfaces', '../../../js_watchfaces/data'].forEach((p) =>
      out.push('ls "' + p + '": ' + ls(p))
    )
    this.wReport.setProperty(hmUI.prop.TEXT, out.join('\n'))
  },

  arm() {
    try {
      ;(alarm.getAllAlarms() || []).forEach((id) => alarm.cancel(id))
    } catch (e) {}
    const ids = []
    ;[1, 2, 3].forEach((n) => {
      try {
        ids.push(alarm.set({ url: SERVICE, delay: 120 * n, store: true, param: 'r' + n }))
      } catch (e) {
        ids.push('ERR')
      }
    })
    this.status('armed ' + ids.join(',') + ': close the app; notifications at +2, +4, +6 min')
  },

  startNow() {
    let code = '?'
    try {
      code = service.start({ url: SERVICE, file: SERVICE, param: 's1', complete_func: () => {} })
    } catch (e) {
      code = 'ERR ' + short(e)
    }
    this.status('start code ' + code + ' (watch for notifications)')
    setTimeout(() => this.report(), 6000)
  }
})
