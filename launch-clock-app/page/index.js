// Launch Clock: wall clock, T-minus / T-plus clock for one launch, and its
// milestone timeline. Tap the mission name to pick another launch; tap the
// big clock to keep the screen on.
import * as hmUI from '@zos/ui'
import { dcall, errText, go, showError, storage } from '../utils/device'
import { BasePage } from '@zeppos/zml/base-page'
import {
  fmtClock,
  fmtIn,
  fmtNet,
  fmtOffset,
  fmtT,
  milestoneWindow,
  resolveSelection
} from '../utils/clock'

const W = 390
const MARGIN = 28

const C_TEXT = 0xffffff
const C_DIM = 0x8a919c
const C_FAINT = 0x50555e
const C_ACCENT = 0x5fb4ff
const C_AMBER = 0xffb340
const C_GREEN = 0x50c878
const C_RED = 0xf05050
const C_LINE = 0x1e222c

const STATUS = { 0: 'TBD', 1: 'TBC', 2: 'Go', 5: 'In flight', 6: 'Success', 7: 'Partial fail', 8: 'Failure' }

const ROWS = 4
const ROW_Y = 254
const ROW_H = 36
const SCREEN_ON_WINDOW = 15 * 60000 // auto keep-awake either side of T-0
const CLOCK_TRUST_MS = 1000 // apply the phone clock offset beyond this

function loadJson(key) {
  try {
    const s = storage.getItem(key, '')
    return s ? JSON.parse(s) : null
  } catch (e) {
    return null
  }
}

// How long until the next refresh, by distance from T-0: holds and slips
// matter most in the last minutes and right after liftoff (NSF replaces the
// NET with the actual liftoff time).
function refreshDelay(diffMs) {
  const a = Math.abs(diffMs)
  if (a < 10 * 60000) return 60000
  if (a < 3600000) return 120000
  if (a < 6 * 3600000) return 600000
  return 1800000
}

Page(
  BasePage({
    onInit() {
      try {
        this.init()
      } catch (e) {
        this.initErr = e
      }
    },

    init() {
      this.lc = loadJson('data') // { launches, tl, at }
      this.selId = storage.getItem('sel', null) // null until the phone tells us
      this.offset = 0 // phone clock minus watch clock, when trusted
      this.nextFetch = 0
      this.fetching = false
      this.screenOn = false
      this.forceScreen = false
      this.timer = null
      this.status = this.lc ? 'cached' : 'loading…'
      this.startedAt = Date.now()
      this.lastError = null
    },

    build() {
      try {
        if (this.initErr) throw this.initErr
        this.buildUi()
      } catch (e) {
        this.dead = true
        showError('build', e)
      }
    },

    buildUi() {
      try {
        hmUI.setStatusBarVisible(false)
      } catch (e) {}
      try {
        dcall('setWakeUpRelaunch', { relaunch: true }) // screen-off returns here, not to the face
      } catch (e) {}

      const text = (o) =>
        hmUI.createWidget(hmUI.widget.TEXT, Object.assign({
          x: MARGIN, w: W - 2 * MARGIN,
          align_h: hmUI.align.CENTER_H,
          align_v: hmUI.align.CENTER_V,
          text_style: hmUI.text_style.NONE,
          text: ''
        }, o))

      hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: W, h: 450, color: 0x000000 })
      this.wClock = text({ y: 12, h: 44, text_size: 36, color: 0xcfd6e0 })
      this.wName = text({ y: 60, h: 36, text_size: 28, color: C_ACCENT, text_style: hmUI.text_style.ELLIPSIS })
      this.wSub = text({ y: 96, h: 26, text_size: 20, color: C_DIM, text_style: hmUI.text_style.ELLIPSIS })
      this.wBig = text({ x: 0, w: W, y: 128, h: 76, text_size: 56, color: C_TEXT })
      this.wNet = text({ y: 206, h: 26, text_size: 20, color: C_DIM })
      hmUI.createWidget(hmUI.widget.FILL_RECT, { x: MARGIN, y: 242, w: W - 2 * MARGIN, h: 2, color: C_LINE })
      this.wRows = []
      for (let i = 0; i < ROWS; i++) {
        const y = ROW_Y + i * ROW_H
        this.wRows.push({
          label: text({ y: y, h: ROW_H, w: 210, text_size: 24, align_h: hmUI.align.LEFT, text_style: hmUI.text_style.ELLIPSIS }),
          right: text({ x: W - MARGIN - 124, y: y, h: ROW_H, w: 124, text_size: 22, align_h: hmUI.align.RIGHT })
        })
      }
      this.wStatus = text({ x: 40, w: W - 80, y: 402, h: 28, text_size: 18, color: C_FAINT })

      // tap the mission name to choose a launch
      const pick = () => go('page/pick')
      this.wName.addEventListener(hmUI.event.CLICK_UP, pick)
      this.wSub.addEventListener(hmUI.event.CLICK_UP, pick)
      // tap the big clock to pin the screen on (again to go back to auto)
      // (with no data yet, the same tap retries the fetch instead)
      this.wBig.addEventListener(hmUI.event.CLICK_UP, () => {
        if (this.lc) this.forceScreen = !this.forceScreen
        else this.nextFetch = 0
        this.tick(true)
      })
      // tap the status line to refresh now
      this.wStatus.addEventListener(hmUI.event.CLICK_UP, () => {
        this.nextFetch = 0
        this.tick(true)
      })

      // The phone keeps the last good response; ask for it first (one quick
      // Bluetooth round trip) so the clock is up while the slow refresh runs.
      if (!this.lc) {
        this.fetching = true
        this.request({ method: 'CACHED' })
          .then((d) => {
            if (!this.lc && d && d.launches) {
              this.lc = d
              if (this.selId === null && typeof d.sel === 'number') this.selId = d.sel
              this.status = 'cached ' + fmtClock(new Date(d.now)).slice(0, 5) + ' · refreshing…'
            }
          })
          .catch(() => {})
          .then(() => {
            this.fetching = false
            this.tick(true)
          })
      }
      this.tick(true)
    },

    clockNow() {
      return Date.now() + this.offset
    },

    // Re-arm on the next whole second of corrected time, so the display
    // flips in step with real seconds rather than drifting across them.
    schedule() {
      const delay = 1000 - (this.clockNow() % 1000) + 5
      this.timer = setTimeout(() => this.tick(false), delay)
    },

    tick(once) {
      if (this.timer && once) {
        clearTimeout(this.timer)
        this.timer = null
      }
      if (this.dead) return
      try {
        const now = this.clockNow()
        this.render(now)
        if (!this.fetching && now >= this.nextFetch) this.refresh()
      } catch (e) {
        // keep ticking, but put the error where it can be read
        this.status = errText('tick', e).replace(/\n/g, ' ')
        try {
          this.wStatus.setProperty(hmUI.prop.TEXT, this.status)
          this.wStatus.setProperty(hmUI.prop.COLOR, 0xff5050)
        } catch (e2) {}
      }
      this.schedule()
    },

    render(now) {
      this.wClock.setProperty(hmUI.prop.TEXT, fmtClock(new Date(now)))
      const launches = (this.lc && this.lc.launches) || []
      const l = resolveSelection(launches, this.selId, now)
      this.current = l

      if (!this.lc) {
        this.renderLoading(now)
        return
      }
      if (!l) {
        this.wName.setProperty(hmUI.prop.TEXT, launches.length ? 'no launch selected' : 'no launches')
        this.wSub.setProperty(hmUI.prop.TEXT, 'tap to pick')
        this.wBig.setProperty(hmUI.prop.MORE, { text: 'T-:--:--', text_size: 56 })
        this.wBig.setProperty(hmUI.prop.COLOR, C_FAINT)
        this.wNet.setProperty(hmUI.prop.TEXT, '')
        this.renderRows(null, 0)
        this.setScreen(this.forceScreen)
        this.renderStatus()
        return
      }

      const diff = now - l.t
      this.wName.setProperty(hmUI.prop.TEXT, l.n)
      this.wSub.setProperty(hmUI.prop.TEXT, [l.v, l.p].filter(Boolean).join(' · '))
      const big = fmtT(diff)
      this.wBig.setProperty(hmUI.prop.MORE, { text: big, text_size: big.length > 10 ? 44 : 56 })
      let color = C_TEXT
      if (l.s === 8) color = C_RED
      else if (diff >= 0) color = C_GREEN
      else if (diff > -60000) color = C_AMBER
      this.wBig.setProperty(hmUI.prop.COLOR, color)
      this.wNet.setProperty(
        hmUI.prop.TEXT,
        (diff < 0 ? 'NET ' : 'T-0 ') + fmtNet(l.t) + ' · ' + (STATUS[l.s] || 'status ' + l.s)
      )

      const tl = this.lc.tl && this.lc.tl.i === l.i ? this.lc.tl.items : null
      this.renderRows(tl, diff)
      if ((!this.lc.tl || this.lc.tl.i !== l.i) && this.tlAskedFor !== l.i && !this.fetching) {
        this.tlAskedFor = l.i // selection moved on; fetch its timeline once
        this.nextFetch = 0
      }
      this.setScreen(this.forceScreen || Math.abs(diff) < SCREEN_ON_WINDOW)
      this.renderStatus()
    },

    // No data at all yet: say so in the big type, not just the status line.
    renderLoading(now) {
      const secs = Math.max(0, Math.floor((now - this.startedAt) / 1000))
      if (this.lastError && !this.fetching) {
        this.wName.setProperty(hmUI.prop.TEXT, 'No launch data')
        this.wSub.setProperty(hmUI.prop.TEXT, this.lastError)
        this.wBig.setProperty(hmUI.prop.MORE, { text: 'retry', text_size: 56 })
        this.wBig.setProperty(hmUI.prop.COLOR, C_AMBER)
        this.wNet.setProperty(hmUI.prop.TEXT, 'tap to try again · is the phone near?')
      } else {
        this.wName.setProperty(hmUI.prop.TEXT, 'Loading launches')
        this.wSub.setProperty(hmUI.prop.TEXT, 'Next Spaceflight via your phone')
        this.wBig.setProperty(hmUI.prop.MORE, { text: ['·', '· ·', '· · ·'][secs % 3], text_size: 56 })
        this.wBig.setProperty(hmUI.prop.COLOR, C_ACCENT)
        this.wNet.setProperty(hmUI.prop.TEXT, secs + ' s · usually about 10 s')
      }
      this.renderRows(null, 0)
      this.setScreen(this.forceScreen)
      this.renderStatus()
    },

    renderRows(items, diff) {
      const el = diff / 1000
      const win = items && items.length ? milestoneWindow(items, el, ROWS) : []
      for (let i = 0; i < ROWS; i++) {
        const r = this.wRows[i]
        const m = win[i]
        if (!m) {
          const msg = i === 0 && this.current ? (items ? 'no milestones' : 'milestones loading…') : ''
          r.label.setProperty(hmUI.prop.TEXT, msg)
          r.label.setProperty(hmUI.prop.COLOR, C_FAINT)
          r.right.setProperty(hmUI.prop.TEXT, '')
          continue
        }
        r.label.setProperty(hmUI.prop.TEXT, m.label)
        r.label.setProperty(hmUI.prop.COLOR, m.past ? C_FAINT : m.next ? C_TEXT : C_DIM)
        r.right.setProperty(hmUI.prop.TEXT, m.next ? fmtIn((m.sec - el) * 1000) : fmtOffset(m.sec))
        r.right.setProperty(hmUI.prop.COLOR, m.past ? C_FAINT : m.next ? C_AMBER : C_DIM)
      }
    },

    renderStatus() {
      const bits = [this.status]
      if (this.offset) bits.push('Δ' + (this.offset > 0 ? '+' : '') + (this.offset / 1000).toFixed(1) + 's')
      if (this.screenOn) bits.push(this.forceScreen ? 'screen pinned' : 'screen on')
      this.wStatus.setProperty(hmUI.prop.TEXT, bits.join(' · '))
    },

    setScreen(on) {
      if (on === this.screenOn) return
      this.screenOn = on
      try {
        if (on) {
          dcall('setPageBrightTime', { brightTime: 2 * 3600000 })
          dcall('pauseDropWristScreenOff', { duration: 0 })
        } else {
          dcall('resetPageBrightTime')
          dcall('resetDropWristScreenOff')
        }
      } catch (e) {}
    },

    // Measure the watch clock against the phone's over a short round trip;
    // correct only when the gap is clearly bigger than the BLE latency.
    syncClock() {
      const t0 = Date.now()
      return this.request({ method: 'PING' }).then((r) => {
        const t1 = Date.now()
        if (!r || !r.now || t1 - t0 > 2000) return
        const off = r.now - (t0 + t1) / 2
        this.offset = Math.abs(off) > CLOCK_TRUST_MS ? Math.round(off) : 0
      }).catch(() => {})
    },

    refresh() {
      this.fetching = true
      this.status = 'refreshing…'
      this.renderStatus()
      this.syncClock()
        .then(() => this.request({ method: 'LAUNCHES', params: { sel: this.selId } }))
        .then((d) => {
          this.fetching = false
          const now = this.clockNow()
          if (!d || d.error || !d.launches) {
            this.lastError = (d && d.error) || 'no data'
            this.status = 'error: ' + this.lastError + ' · tap'
            this.nextFetch = now + 60000
            return
          }
          // keep a timeline we already had if this response lacks one
          if (!d.tl && this.lc && this.lc.tl) d.tl = this.lc.tl
          this.lastError = null
          d.at = now
          if (this.selId === null && typeof d.sel === 'number') {
            this.selId = d.sel // the phone remembers the pick across launches
            storage.setItem('sel', d.sel)
          }
          this.lc = d
          try {
            storage.setItem('data', JSON.stringify(d))
          } catch (e) {}
          this.status = (d.stale ? 'phone offline, cached' : 'updated') + ' ' + fmtClock(new Date(now)).slice(0, 5)
          const l = resolveSelection(d.launches, this.selId, now)
          this.nextFetch = now + (l ? refreshDelay(now - l.t) : 1800000)
          this.tick(true)
        })
        .catch(() => {
          this.fetching = false
          this.lastError = 'phone unreachable'
          this.status = 'phone unreachable · tap'
          this.nextFetch = this.clockNow() + 60000
        })
    },

    onDestroy() {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
      if (this.screenOn) this.setScreen(false)
    }
  })
)
