// TEMPORARY diagnostics: the background logger's state, what the probe
// services left behind as seen from a page, and whether this app can reach
// the battery log the watch face writes.
import * as hmUI from '@zos/ui'
import * as fs from '@zos/fs'
import * as alarm from '@zos/alarm'
import * as service from '@zos/app-service'
import { LocalStorage } from '@zos/storage'

const FACE_APP_ID = 25080701
const HEXES = ['017EB37D', '017eb37d', '17EB37D', '17eb37d', '25080701']
const ROOTS = ['../../../js_watchfaces/data/', '../../js_watchfaces/data/', '../../../../js_watchfaces/data/', '../../../js_watchfaces/', '../../js_watchfaces/', '../']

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
        x: x, y: 42, w: 112, h: 48, radius: 12, text: label, text_size: 18, color: 0xffffff,
        normal_color: 0x1d2a3a, press_color: 0x2d4a6a, click_func: fn
      })
    button(22, 'Arm test', () => this.arm())
    button(139, 'Probe now', () => this.startSvc('app-service/probe'))
    button(256, 'Ping now', () => this.startSvc('app-service/ping'))
    this.wStatus = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 24, y: 94, w: 342, h: 44, text: '', text_size: 16, color: 0xffb340, text_style: hmUI.text_style.WRAP
    })
    this.wReport = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 24, y: 140, w: 342, h: 560, text: '', text_size: 16, color: 0xc8ced6, text_style: hmUI.text_style.WRAP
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
    // 1. the background logger
    const log = readTxt('battery.csv')
    const lines = log ? log.split('\n').filter(Boolean) : []
    out.push('bg log: ' + size('battery.csv') + 'B, ' + lines.length + ' lines' +
      (lines.length ? ', last ' + lines[lines.length - 1] : ''))
    let pending = []
    try {
      pending = alarm.getAllAlarms() || []
    } catch (e) {}
    const aid = Number(readTxt('alarm.txt')) || 0
    let svc = '?'
    try {
      svc = (service.getAllAppServices() || []).length
    } catch (e) {}
    out.push('logger alarm #' + aid + (pending.indexOf(aid) >= 0 ? ' pending' : ' NOT pending') +
      ' | alarms ' + pending.length + ' services ' + svc)
    // 2. what the probe service left behind, as this page sees it
    out.push('svc.txt: ' + (readTxt('svc.txt') || '-') + ' | svc2 ' + size('svc2.txt') + 'B')
    try {
      const store = new LocalStorage()
      out.push('LS n=' + store.getItem('n', '-') + ' last=' + store.getItem('last', '-'))
    } catch (e) {
      out.push('LS ' + short(e))
    }
    // 3. the watch face's log: through the appId option, then relative paths
    try {
      const fd = fs.openSync({ path: 'battery.csv', flag: fs.O_RDONLY, options: { appId: FACE_APP_ID } })
      out.push('face via appId: fd ' + fd)
      if (fd >= 0) fs.closeSync({ fd: fd })
    } catch (e) {
      out.push('face via appId: ' + short(e))
    }
    let found = ''
    for (let i = 0; i < ROOTS.length && !found; i++) {
      for (let j = 0; j < HEXES.length && !found; j++) {
        const p = ROOTS[i] + HEXES[j] + '/battery.csv'
        const s = size(p)
        if (s >= 0) found = p + ' ' + s + 'B'
      }
    }
    out.push('face via path: ' + (found || 'not found'))
    // 4. directory layout
    ;['', '..', '../..', '../../..', '../../../js_watchfaces', '../../../js_watchfaces/data'].forEach((p) =>
      out.push('ls "' + p + '": ' + ls(p))
    )
    this.wReport.setProperty(hmUI.prop.TEXT, out.join('\n'))
  },

  // Two file-write probes and two phone pings, woken by alarms with the app
  // closed: +2 and +4 minutes (probe), +3 and +5 minutes (ping).
  arm() {
    const plan = [['app-service/probe', 120, 'r1'], ['app-service/ping', 180, 'p1'], ['app-service/probe', 240, 'r2'], ['app-service/ping', 300, 'p2']]
    const ids = plan.map((p) => {
      try {
        return alarm.set({ url: p[0], delay: p[1], store: true, param: p[2] })
      } catch (e) {
        return 'ERR'
      }
    })
    this.status('armed ' + ids.join(',') + '. Leave the app, let the screen go dark: 4 notifications in 2 to 5 min')
  },

  // start a probe right now, from the foreground with the screen on
  startSvc(file) {
    let code = '?'
    try {
      code = service.start({ file: file, url: file, param: 'now', complete_func: () => {} })
    } catch (e) {
      code = 'ERR ' + short(e)
    }
    this.status(file.split('/')[1] + ' start code ' + code + ' (watch for a notification)')
    setTimeout(() => this.report(), 6000)
  }
})
