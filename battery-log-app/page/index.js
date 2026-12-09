// Battery Log: shows what the background logger has been doing, keeps it
// running, and uploads the stored readings through the phone. Every open:
// record a reading, (re)arm the logger if it looks stalled, upload.
import * as hmUI from '@zos/ui'
import { Battery } from '@zos/sensor'
import { queryPermission, requestPermission } from '@zos/app'
import * as service from '@zos/app-service'
import * as alarm from '@zos/alarm'
import { BasePage } from '@zeppos/zml/base-page'
import { appendReading, dropUpTo, readReadings, readState, writeState } from '../utils/log'

const W = 390
const SERVICE = 'app-service/logger'
const PERM = 'device:os.bg_service'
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
      this.wUpload = text(224, 20, C_DIM, 52)
      this.wNote = text(280, 18, C_DIM, 46)
      const button = (x, w, label, fn) =>
        hmUI.createWidget(hmUI.widget.BUTTON, {
          x: x, y: 336, w: w, h: 56, radius: 14, text: label, text_size: 22, color: 0xffffff,
          normal_color: 0x1d2a3a, press_color: 0x2d4a6a, click_func: fn
        })
      button(40, 150, 'Upload', () => this.upload())
      button(200, 150, 'Restart', () => this.restart('restarted by hand'))

      try {
        appendReading(nowS(), new Battery().getCurrent())
      } catch (e) {
        writeState({ lastError: 'page read: ' + e })
      }
      this.render()
      this.ensurePermission(() => {
        const st = readState()
        if (!st.lastRun || nowS() - st.lastRun > STALE_S) this.restart('logger was not running')
        this.upload()
      })
    },

    ensurePermission(next) {
      try {
        const [status] = queryPermission({ permissions: [PERM] })
        if (status === 2) return next()
        requestPermission({
          permissions: [PERM],
          callback: ([result]) => {
            writeState({ permission: result === 2 ? 'granted' : 'refused (' + result + ')' })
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
      try {
        service.start({
          file: SERVICE,
          param: 'page',
          complete_func: (r) => {
            writeState({ startResult: r && r.result ? 'ok' : 'failed', startWhy: why, startAt: nowS() })
            this.render()
          }
        })
      } catch (e) {
        writeState({ startResult: 'error: ' + e, startAt: nowS() })
      }
      this.render()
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
      this.wUpload.setProperty(hmUI.prop.TEXT,
        'uploaded: ' + (st.lastUpload ? hhmm(st.lastUpload) + ', ' + (st.uploaded || 0) + ' total' : 'never') +
        (st.startResult ? '\nstart: ' + st.startResult : ''))
    }
  })
)
