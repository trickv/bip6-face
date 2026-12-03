// Launch picker: "Auto" (follow the next launch) plus the upcoming launches
// from the last fetch. Space Coast launches get an amber second line.
import * as hmUI from '@zos/ui'
import { go, showError, storage } from '../shared/device'
import { fmtNet, resolveSelection } from '../shared/clock'

const W = 390
const MARGIN = 24
const TOP = 64
const ROW_H = 76

const C_TEXT = 0xffffff
const C_DIM = 0x8a919c
const C_ACCENT = 0x5fb4ff
const C_AMBER = 0xffb340
const C_CARD = 0x14171d
const C_CARD_SEL = 0x1d2a3a

Page({
  build() {
    try {
      this.buildUi()
    } catch (e) {
      showError('picker', e)
    }
  },

  buildUi() {
    try {
      hmUI.setStatusBarVisible(false)
    } catch (e) {}
    let data = null
    try {
      data = JSON.parse(storage.getItem('data', '') || 'null')
    } catch (e) {}
    const launches = (data && data.launches) || []
    const selId = storage.getItem('sel', 0) || 0
    const now = Date.now()
    const shown = resolveSelection(launches, selId, now)

    const rows = [{ auto: true }].concat(launches)
    const pageH = Math.max(450, TOP + rows.length * ROW_H + 60)
    hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: W, h: pageH, color: 0x000000 })
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 14, w: W, h: 40,
      text: 'Pick a launch', text_size: 28, color: C_ACCENT,
      align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V
    })

    const choose = (id) => () => {
      if (id) storage.setItem('sel', id)
      else storage.removeItem('sel')
      go('page/index')
    }

    rows.forEach((r, i) => {
      const y = TOP + i * ROW_H
      const selected = r.auto ? !selId : r.i === selId
      const title = r.auto
        ? 'Auto: next launch'
        : r.n
      const sub = r.auto
        ? (shown && !selId ? 'now ' + shown.n : 'follows the schedule')
        : fmtNet(r.t) + ' · ' + [r.v, r.p].filter(Boolean).join(' · ')
      const onClick = choose(r.auto ? 0 : r.i)
      const card = hmUI.createWidget(hmUI.widget.FILL_RECT, {
        x: MARGIN, y: y, w: W - 2 * MARGIN, h: ROW_H - 8, radius: 14,
        color: selected ? C_CARD_SEL : C_CARD
      })
      const t1 = hmUI.createWidget(hmUI.widget.TEXT, {
        x: MARGIN + 16, y: y + 4, w: W - 2 * MARGIN - 32, h: 34,
        text: title, text_size: 24, color: selected ? C_ACCENT : C_TEXT,
        text_style: hmUI.text_style.ELLIPSIS, align_v: hmUI.align.CENTER_V
      })
      const t2 = hmUI.createWidget(hmUI.widget.TEXT, {
        x: MARGIN + 16, y: y + 36, w: W - 2 * MARGIN - 32, h: 28,
        text: sub, text_size: 18, color: r.fl ? C_AMBER : C_DIM,
        text_style: hmUI.text_style.ELLIPSIS, align_v: hmUI.align.CENTER_V
      })
      ;[card, t1, t2].forEach((w) => w.addEventListener(hmUI.event.CLICK_UP, onClick))
    })

    if (!launches.length) {
      hmUI.createWidget(hmUI.widget.TEXT, {
        x: MARGIN, y: TOP + ROW_H + 10, w: W - 2 * MARGIN, h: 60,
        text: 'no launch list yet: open the clock with the phone nearby',
        text_size: 20, color: C_DIM, text_style: hmUI.text_style.WRAP,
        align_h: hmUI.align.CENTER_H
      })
    }
  }
})
