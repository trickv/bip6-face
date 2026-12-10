// Battery Log: shows what the background logger has been doing, keeps it
// running, and uploads the stored readings through the phone. Every open:
// record a reading, (re)arm the logger if it looks stalled, upload.
import * as hmUI from '@zos/ui'
import { Battery } from '@zos/sensor'
import { queryPermission, requestPermission } from '@zos/app'
import * as service from '@zos/app-service'
import * as alarm from '@zos/alarm'
import * as router from '@zos/router'
import * as fs from '@zos/fs'
import { BasePage } from '@zeppos/zml/base-page'
import { appendReading, dropUpTo, readReadings, readState, writeState } from '../utils/log'

const W = 390
const SERVICE = 'app-service/logger'
const PERMS = ['device:os.bg_service', 'device:os.notification', 'device:os.local_storage']
const STALE_S = 40 * 60 // logger silent this long: restart it
const CHUNK = 400

const C_TEXT = 0xffffff
const C_DIM = 0x8a919c
const C_OK = 0x50c878
const C_WARN = 0xffb340
const C_BAD = 0xf05050

function two(n) {
  return n < 10 ? '0' + n : '' + n
}
function hhmm(t) {
  if (!t) return 'never'
  const d = new Date(t * 1000)
  return two(d.getHours()) + ':' + two(d.getMinutes())
}
function nowS() {
  return Math.floor(Date.now() / 1000)
}

Page(
  BasePage({
    build() {
      try {
        hmUI.setStatusBarVisible(false)
      } catch (e) {}
      const text = (y, size, color, h) =>
        hmUI.createWidget(hmUI.widget.TEXT, {
          x: 30, y: y, w: W - 60, h: h || size + 10, text: '', text_size: size, color: color,
          align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V, text_style: hmUI.text_style.WRAP
        })
      text(18, 26, 0x5fb4ff).setProperty(hmUI.prop.TEXT, 'Battery Log')
      this.wPct = text(52, 64, C_TEXT, 76)
      this.wStored = text(134, 20, C_DIM)
      this.wLogger = text(164, 20, C_DIM)
      this.wAlarm = text(194, 20, C_DIM)
      this.wUpload = text(222, 18, C_DIM, 66)
      this.wNote = text(286, 16, C_DIM, 46)
      const button = (x, w, label, fn) =>
        hmUI.createWidget(hmUI.widget.BUTTON, {
          x: x, y: 336, w: w, h: 56, radius: 14, text: label, text_size: 22, color: 0xffffff,
          normal_color: 0x1d2a3a, press_color: 0x2d4a6a, click_func: fn
        })
      button(40, 150, 'Upload', () => this.upload())
      button(200, 150, 'Storage', () => {
        try {
          router.push({ url: 'page/lsread' })
        } catch (e) {}
      })

      try {
        appendReading(nowS(), new Battery().getCurrent())
      } catch (e) {
        writeState({ lastError: 'page read: ' + e })
      }
      this.render()
      this.ensurePermission(() => {
        const st = readState()
        let pending = 0
        try {
          pending = (alarm.getAllAlarms() || []).length
        } catch (e) {}
        // only re-arm when nothing is pending, so a scheduled wake-up gets
        // its chance to fire before we judge it
        this.upload()
        this.runProbe()
      })
    },

    ensurePermission(next) {
      try {
        const status = queryPermission({ permissions: PERMS })
        if (status.every((x) => x === 2)) return next()
        requestPermission({
          permissions: PERMS,
          callback: (results) => {
            const ok = results.every((x) => x === 2)
            writeState({ permission: ok ? 'granted' : 'refused (' + results.join(',') + ')' })
            this.render()
            next()
          }
        })
      } catch (e) {
        writeState({ permission: 'error: ' + e })
        next()
      }
    },

    // Cancel any alarms of ours, then run the service now: it records a
    // reading and arms the next wake-up itself.
    restart(why) {
      try {
        ;(alarm.getAllAlarms() || []).forEach((id) => alarm.cancel(id))
      } catch (e) {}
      // The types call the path `file`; Zepp's examples use `url`. Pass
      // both, and keep start()'s return code: 0 ok, 5 not supported,
      // 6 prohibited, 7 too many services.
      try {
        const code = service.start({
          file: SERVICE,
          url: SERVICE,
          param: 'page',
          complete_func: (r) => {
            writeState({ startResult: (r && r.result ? 'ok' : 'failed') + ' (code ' + readState().startCode + ')' })
            this.render()
          }
        })
        writeState({ startCode: String(code), startWhy: why, startAt: nowS() })
      } catch (e) {
        writeState({ startResult: 'error: ' + e, startAt: nowS() })
      }
      // Arm the first wake-up from here too, so alarms get tested even if
      // starting the service directly is refused.
      try {
        const id = alarm.set({ url: SERVICE, delay: 15 * 60, store: true, param: 'page-alarm' })
        writeState({ pageAlarm: id ? 'armed #' + id : 'set returned 0' })
      } catch (e) {
        writeState({ pageAlarm: 'error: ' + e })
      }
      this.render()
    },

    // TEMPORARY: free the single service slot (stop everything, cancel all
    // alarms), start the notification probe, and arm an alarm to wake it
    // again in 2 minutes. A notification proves the service code ran.
    runProbe() {
      const file = 'app-service/probe_s'
      const readTxt = (path) => {
        try {
          const v = fs.readFileSync({ path: path, options: { encoding: 'utf8' } })
          return typeof v === 'string' && v ? v : ''
        } catch (e) {
          return ''
        }
      }
      // what the page can see of each background write (c: via appId)
      const readC = () => {
        try {
          const fd = fs.openSync({ path: 's_c.txt', flag: fs.O_RDONLY, options: { appId: 25080706 } })
          const buf = new ArrayBuffer(64)
          const n = fs.readSync({ fd: fd, buffer: buf })
          fs.closeSync({ fd: fd })
          return n > 0 ? 'yes' : 'empty'
        } catch (e) {
          return 'no'
        }
      }
      try {
        ;(service.getAllAppServices() || []).forEach((f) => service.stop({ file: f, url: f, complete_func: () => {} }))
      } catch (e) {}
      try {
        ;(alarm.getAllAlarms() || []).forEach((id) => alarm.cancel(id))
      } catch (e) {}
      ;['s_a.txt', 's_b.txt'].forEach((p) => {
        try {
          fs.writeFileSync({ path: p, data: '', options: { encoding: 'utf8' } })
        } catch (e) {}
      })
      try {
        fs.writeFileSync({ path: 'pw.txt', data: 'page', options: { encoding: 'utf8' } })
      } catch (e) {}
      const show = (extra) => {
        const seen = 'page sees a:' + (readTxt('s_a.txt') ? 'yes' : 'no') + ' b:' + (readTxt('s_b.txt') ? 'yes' : 'no') + ' c:' + readC()
        this.wNote.setProperty(hmUI.prop.TEXT, extra + '\n' + seen)
      }
      setTimeout(() => {
        let code = '?'
        try {
          code = String(service.start({ file: file, url: file, param: 'start', complete_func: () => {} }))
        } catch (e) {
          code = 'err'
        }
        show('start ' + code)
        setTimeout(() => show('start ' + code), 4000)
      }, 1500)
    },

    upload() {
      const rows = readReadings()
      if (!rows.length) return this.note('nothing to upload')
      const batch = rows.slice(0, CHUNK)
      this.note('uploading ' + batch.length + '…')
      this.request({ method: 'UPLOAD', params: { readings: batch } }, { timeout: 30000 })
        .then((r) => {
          if (!r || r.error) return this.note('upload: ' + ((r && r.error) || 'no reply'), C_BAD)
          const left = dropUpTo(batch[batch.length - 1][0])
          const st = readState()
          writeState({ lastUpload: nowS(), uploaded: (st.uploaded || 0) + batch.length })
          this.note('uploaded ' + batch.length + (r.added !== undefined ? ' (' + r.added + ' new)' : ''), C_OK)
          if (left && rows.length > CHUNK) this.upload()
        })
        .catch((e) => this.note('upload: phone unreachable', C_BAD))
    },

    note(msg, color) {
      this.wNote.setProperty(hmUI.prop.TEXT, msg)
      this.wNote.setProperty(hmUI.prop.COLOR, color || C_DIM)
      this.render()
    },

    render() {
      let pct = '--'
      try {
        pct = new Battery().getCurrent() + '%'
      } catch (e) {}
      const rows = readReadings()
      const st = readState()
      const age = st.lastRun ? nowS() - st.lastRun : null
      this.wPct.setProperty(hmUI.prop.TEXT, pct)
      this.wStored.setProperty(hmUI.prop.TEXT,
        'on watch: ' + rows.length + ' readings' + (rows.length ? ', newest ' + hhmm(rows[rows.length - 1][0]) : ''))
      this.wLogger.setProperty(hmUI.prop.TEXT,
        'logger: ' + (st.lastRun ? 'ran ' + hhmm(st.lastRun) + ' (' + (st.runs || 0) + ' runs)' : 'not run yet'))
      this.wLogger.setProperty(hmUI.prop.COLOR, age === null ? C_WARN : age < STALE_S ? C_OK : C_BAD)
      let alarmText = st.lastError ? 'error: ' + st.lastError
        : st.alarmId ? 'next wake-up armed (#' + st.alarmId + ')' : 'no wake-up armed'
      if (st.permission && st.permission !== 'granted') alarmText = 'permission ' + st.permission
      this.wAlarm.setProperty(hmUI.prop.TEXT, alarmText)
      this.wAlarm.setProperty(hmUI.prop.COLOR, st.lastError || !st.alarmId ? C_WARN : C_DIM)
      let svc = '?'
      let alarms = '?'
      try {
        svc = String((service.getAllAppServices() || []).length)
      } catch (e) {}
      try {
        alarms = String((alarm.getAllAlarms() || []).length)
      } catch (e) {}
      this.wUpload.setProperty(hmUI.prop.TEXT,
        'uploaded: ' + (st.lastUpload ? hhmm(st.lastUpload) + ', ' + (st.uploaded || 0) + ' total' : 'never') +
        '\nstart: ' + (st.startResult || '–') + ' · alarm: ' + (st.pageAlarm || '–') +
        '\nservices running ' + svc + ' · alarms pending ' + alarms)
    }
  })
)
