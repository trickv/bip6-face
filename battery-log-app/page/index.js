// Battery Log: reads the battery readings the GLX Gears watch face logs on
// each wake and uploads the new ones through the phone to watch-battery on
// yellow (https://watch-battery.yellow.v9n.us). Uploads on every open.
import * as hmUI from '@zos/ui'
import { Battery } from '@zos/sensor'
import { BasePage } from '@zeppos/zml/base-page'
import { readFaceLog, readSent, writeSent } from '../utils/log'

const W = 390
const CHUNK = 400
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
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: 95, y: 336, w: 200, h: 56, radius: 14, text: 'Upload', text_size: 22, color: 0xffffff,
        normal_color: 0x1d2a3a, press_color: 0x2d4a6a, click_func: () => this.upload()
      })
      this.render()
      this.upload()
    },

    render() {
      try {
        this.wPct.setProperty(hmUI.prop.TEXT, new Battery().getCurrent() + '%')
      } catch (e) {}
      const rows = readFaceLog()
      const sent = readSent()
      if (rows === null) {
        this.wLog.setProperty(hmUI.prop.TEXT, 'no log from the watch face yet\n(needs GLX Gears 1.0.6+)')
        this.wLog.setProperty(hmUI.prop.COLOR, C_WARN)
      } else {
        this.wLog.setProperty(hmUI.prop.TEXT, 'face log: ' + rows.length + ' readings' +
          (rows.length ? '\nnewest ' + stamp(rows[rows.length - 1][0]) : ''))
        this.wLog.setProperty(hmUI.prop.COLOR, rows.length ? C_OK : C_WARN)
      }
      const pending = rows ? rows.filter((r) => r[0] > sent).length : 0
      this.wSent.setProperty(hmUI.prop.TEXT, 'to upload: ' + pending +
        '\nuploaded up to: ' + (sent ? stamp(sent) : 'nothing yet'))
      return { rows: rows || [], sent: sent }
    },

    upload() {
      const { rows, sent } = this.render()
      const fresh = rows.filter((r) => r[0] > sent)
      if (!fresh.length) return this.note('nothing new to upload')
      const batch = fresh.slice(0, CHUNK)
      this.note('uploading ' + batch.length + '…')
      this.request({ method: 'UPLOAD', params: { readings: batch } }, { timeout: 30000 })
        .then((r) => {
          if (!r || r.error) return this.note('upload: ' + ((r && r.error) || 'no reply'), C_BAD)
          writeSent(batch[batch.length - 1][0])
          this.note('uploaded ' + batch.length + (r.added !== undefined ? ' (' + r.added + ' new)' : ''), C_OK)
          if (fresh.length > CHUNK) this.upload()
        })
        .catch(() => this.note('upload: phone unreachable', C_BAD))
    },

    note(msg, color) {
      this.wNote.setProperty(hmUI.prop.TEXT, msg)
      this.wNote.setProperty(hmUI.prop.COLOR, color || C_DIM)
      this.render()
    }
  })
)
