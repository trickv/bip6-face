// Battery Log: a background service (app-service/logger.js), woken by a
// repeating alarm every 15 minutes, appends the battery level to a file on
// the watch. This page shows what has been logged, takes manual samples,
// and uploads everything new through the phone to watch-battery on yellow
// (https://watch-battery.yellow.v9n.us): the background readings, manual
// samples, and the log the GLX Gears watch face keeps on each wake.
// The phone side only answers while the Zepp app is open on the phone, so
// every request has a timeout and a failed upload retries for a while.
import * as hmUI from '@zos/ui'
import * as router from '@zos/router'
import * as alarm from '@zos/alarm'
import * as service from '@zos/app-service'
import { Battery } from '@zos/sensor'
import { queryPermission, requestPermission } from '@zos/app'
import { BasePage } from '@zeppos/zml/base-page'
import {
  appendManual, compactOwnLog, readAlarmId, readFaceLog, readManual, readOwnLog,
  readSent, readSentFace, writeAlarmId, writeSent, writeSentFace
} from '../utils/log'

const W = 390
const CHUNK = 400
const RETRIES = 10
const REQUEST_MS = 20000
const LOGGER = 'app-service/logger'
const PERMS = ['device:os.bg_service']
const C_TEXT = 0xffffff
const C_DIM = 0x8a919c
const C_OK = 0x50c878
const C_WARN = 0xffb340
const C_BAD = 0xf05050

function two(n) {
  return n < 10 ? '0' + n : '' + n
}
function stamp(t) {
  const d = new Date(t * 1000)
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + two(d.getHours()) + ':' + two(d.getMinutes())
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
      this.wLog = text(140, 20, C_DIM, 56)
      this.wSent = text(200, 20, C_DIM, 56)
      this.wNote = text(262, 20, C_DIM, 56)
      const button = (x, y, w, h, size, label, fn) =>
        hmUI.createWidget(hmUI.widget.BUTTON, {
          x: x, y: y, w: w, h: h, radius: 14, text: label, text_size: size, color: 0xffffff,
          normal_color: 0x1d2a3a, press_color: 0x2d4a6a, click_func: fn
        })
      button(40, 332, 150, 56, 22, 'Sample', () => this.sample())
      button(200, 332, 150, 56, 22, 'Upload', () => this.upload())
      button(140, 396, 110, 38, 18, 'Diag', () => {
        try {
          router.push({ url: 'page/diag' })
        } catch (e) {}
      })
      this.render()
      this.withPermissions(() => {
        this.stopLeftovers()
        this.ensureLogger()
        this.render()
      })
      this.upload()
    },

    withPermissions(next) {
      try {
        const status = queryPermission({ permissions: PERMS })
        if (status.every((x) => x === 2)) return next()
        requestPermission({ permissions: PERMS, callback: () => next() })
      } catch (e) {
        next()
      }
    },

    // Nothing of ours should run continuously: the logger is woken by its
    // alarm and exits at once. A leftover service (an earlier build's ping
    // test, hung waiting for the phone) can hold the link to the phone and
    // block every upload, so stop whatever is still running.
    stopLeftovers() {
      try {
        ;(service.getAllAppServices() || []).forEach((f) => {
          try {
            service.stop({ file: f, url: f, complete_func: () => {} })
          } catch (e) {}
        })
      } catch (e) {}
    },

    // One repeating alarm wakes the logger service every 15 minutes. Its id
    // is kept in alarm.txt; with no known alarm, leftovers are cancelled first.
    ensureLogger() {
      try {
        const id = readAlarmId()
        const pending = alarm.getAllAlarms() || []
        if (id && pending.indexOf(id) >= 0) return
        pending.forEach((a) => {
          try {
            alarm.cancel(a)
          } catch (e) {}
        })
        const newId = alarm.set({
          url: LOGGER, delay: 120, store: true,
          repeat_type: alarm.REPEAT_MINUTE, repeat_period: 15, repeat_duration: 1
        })
        if (newId) writeAlarmId(newId)
      } catch (e) {}
    },

    // Manual sample: record now, then upload it (and anything else pending).
    sample() {
      let pct
      try {
        pct = new Battery().getCurrent()
        appendManual(Math.floor(Date.now() / 1000), pct)
      } catch (e) {
        return this.note('sample failed: ' + e, C_BAD)
      }
      this.note('sampled ' + pct + '%', C_OK)
      this.upload()
    },

    // Everything the server has not acknowledged, oldest first: background
    // readings and manual samples newer than sent.txt (manual ones carry
    // 'm': stored as src manual, drawn as dots), and watch-face readings
    // newer than sent_face.txt (k 'f').
    pending() {
      const sent = readSent()
      const sentFace = readSentFace()
      const items = []
      readOwnLog().forEach((r) => {
        if (r[0] > sent) items.push({ r: r, k: 'o' })
      })
      readManual().forEach((r) => {
        if (r[0] > sent) items.push({ r: [r[0], r[1], 'm'], k: 'o' })
      })
      readFaceLog().forEach((r) => {
        if (r[0] > sentFace) items.push({ r: r, k: 'f' })
      })
      items.sort((a, b) => a.r[0] - b.r[0])
      return items
    },

    render() {
      try {
        this.wPct.setProperty(hmUI.prop.TEXT, new Battery().getCurrent() + '%')
      } catch (e) {}
      const own = readOwnLog()
      if (own.length) {
        this.wLog.setProperty(hmUI.prop.TEXT,
          'background log: ' + own.length + ' readings\nnewest ' + stamp(own[own.length - 1][0]))
        this.wLog.setProperty(hmUI.prop.COLOR, C_OK)
      } else {
        const id = readAlarmId()
        this.wLog.setProperty(hmUI.prop.TEXT,
          'background log: nothing yet\n(' + (id ? 'alarm #' + id + ' armed' : 'alarm not armed') + ')')
        this.wLog.setProperty(hmUI.prop.COLOR, C_WARN)
      }
      const items = this.pending()
      const face = items.filter((it) => it.k === 'f').length
      const sent = readSent()
      this.wSent.setProperty(hmUI.prop.TEXT, 'to upload: ' + items.length +
        (face ? ' (' + face + ' from the watch face)' : '') +
        '\nuploaded up to: ' + (sent ? stamp(sent) : 'nothing yet'))
      return items
    },

    // this.request() with a timer of our own: when the link to the phone is
    // stuck, ZML's request can wait forever without failing.
    requestWithTimeout(req) {
      return new Promise((resolve, reject) => {
        let done = false
        const timer = setTimeout(() => {
          if (done) return
          done = true
          reject(new Error('timeout'))
        }, REQUEST_MS)
        this.request(req, { timeout: REQUEST_MS })
          .then((r) => {
            if (done) return
            done = true
            clearTimeout(timer)
            resolve(r)
          })
          .catch((e) => {
            if (done) return
            done = true
            clearTimeout(timer)
            reject(e)
          })
      })
    },

    upload(isRetry) {
      if (!isRetry) this.tries = 0
      if (this.retryTimer) {
        clearTimeout(this.retryTimer)
        this.retryTimer = null
      }
      const items = this.render()
      if (!items.length) return this.note('nothing new to upload')
      const batch = items.slice(0, CHUNK)
      this.note('uploading ' + batch.length + '…')
      this.requestWithTimeout({ method: 'UPLOAD', params: { readings: batch.map((it) => it.r) } })
        .then((r) => {
          if (!r || r.error) return this.note('upload: ' + ((r && r.error) || 'no reply'), C_BAD)
          this.tries = 0
          let newestOwn = 0
          let newestFace = 0
          batch.forEach((it) => {
            if (it.k === 'f') newestFace = Math.max(newestFace, it.r[0])
            else newestOwn = Math.max(newestOwn, it.r[0])
          })
          if (newestOwn) writeSent(newestOwn)
          if (newestFace) writeSentFace(newestFace)
          compactOwnLog(readSent())
          this.note('uploaded ' + batch.length + (r.added !== undefined ? ' (' + r.added + ' new)' : ''), C_OK)
          if (items.length > CHUNK) this.upload()
        })
        .catch(() => {
          this.tries = (this.tries || 0) + 1
          if (this.tries <= RETRIES) {
            this.note('no answer from the phone: open Zepp there (retry ' + this.tries + '/' + RETRIES + ')', C_BAD)
            this.retryTimer = setTimeout(() => this.upload(true), 6000)
          } else {
            this.note('no answer from the phone: open Zepp there, then tap Upload', C_BAD)
          }
        })
    },

    note(msg, color) {
      this.wNote.setProperty(hmUI.prop.TEXT, msg)
      this.wNote.setProperty(hmUI.prop.COLOR, color || C_DIM)
      this.render()
    },

    onDestroy() {
      if (this.retryTimer) clearTimeout(this.retryTimer)
    }
  })
)
