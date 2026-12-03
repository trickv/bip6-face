// Launch Clock: wall clock, T-minus / T-plus clock for one launch, and its
// milestone timeline. Tap the mission name to pick another launch; tap the
// big clock to keep the screen on.
import * as hmUI from '@zos/ui'
import { dcall, errText, go, showError, storage } from '../utils/device'
import { BasePage } from '@zeppos/zml/base-page'
import {
  BOARD_SLOTS,
  boardGlyphs,
  IDLE_GLYPHS,
  LABELS_3,
  LABELS_4,
  fmtClock,
  fmtIn,
  fmtNet,
  fmtOffset,
  layoutBoard,
  loadingGlyphs,
  milestoneWindow,
  resolveSelection
} from '../utils/clock'
import { BOARD } from '../utils/board'

const W = 390
const MARGIN = 28

const C_TEXT = 0xffffff
const C_DIM = 0x8a919c
const C_FAINT = 0x50555e
const C_ACCENT = 0x5fb4ff
const C_AMBER = 0xffb340
const C_RED = 0xf05050
const C_LINE = 0x1e222c

const STATUS = { 0: 'TBD', 1: 'TBC', 2: 'Go', 5: 'In flight', 6: 'Success', 7: 'Partial fail', 8: 'Failure' }

// The big countdown is a bulb board drawn from gen_board.py sprites, one IMG
// per glyph slot, between a blue cap and a blue band carrying HOUR /
// MINUTE / SECOND, like the KSC press-site clock. BOARD_TOP is the top of
// the large-scale bulb grid.
const BOARD_TOP = 106
const BOARD_MAXW = 376
const C_BLUE = 0x134e8a // the clock's blue trim
const CAP_GAP = 8 // the cap sits just above the windows, at either scale
const BAND_Y = BOARD_TOP + BOARD.L.h + 5
const BAND_H = 16

const ROWS = 4
const ROW_Y = 250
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
      this.wClock = text({ y: 4, h: 40, text_size: 34, color: 0xcfd6e0 })
      this.wName = text({ y: 44, h: 30, text_size: 26, color: C_ACCENT, text_style: hmUI.text_style.ELLIPSIS })
      this.wSub = text({ y: 74, h: 22, text_size: 19, color: C_DIM, text_style: hmUI.text_style.ELLIPSIS })
      // the clock housing: blue cap above the black face, blue label band below
      this.capY = BOARD_TOP - CAP_GAP
      this.wCap = hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 4, y: this.capY, w: W - 8, h: 4, color: C_BLUE })
      hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 4, y: BAND_Y, w: W - 8, h: BAND_H, color: C_BLUE })
      // IMGs get an explicit box big enough for any sprite they will show,
      // in case the firmware keeps the box of the image they were made with
      const labW = Math.max.apply(null, Object.keys(BOARD.labels.L.w).map((k) => BOARD.labels.L.w[k]))
      this.labels = []
      for (let i = 0; i < LABELS_4.length; i++) {
        const img = hmUI.createWidget(hmUI.widget.IMG, {
          x: 0, y: BAND_Y, w: labW, h: BOARD.labels.L.h, src: BOARD.prefix + 'Lab_HOUR.png'
        })
        img.setProperty(hmUI.prop.VISIBLE, false)
        this.labels.push({ w: img, src: '', x: -1, y: -1, vis: false })
      }
      // text stand-in for the board, used only for the "retry" error state
      this.wBig = text({ x: 0, w: W, y: BOARD_TOP - 4, h: BOARD.L.h + 8, text_size: 56, color: C_AMBER })
      this.slots = []
      for (let i = 0; i < BOARD_SLOTS; i++) {
        const img = hmUI.createWidget(hmUI.widget.IMG, {
          x: 0, y: BOARD_TOP, w: BOARD.L.imgW, h: BOARD.L.imgH, src: BOARD.prefix + 'L_blank.png'
        })
        img.setProperty(hmUI.prop.VISIBLE, false)
        this.slots.push({ w: img, src: '', x: -1, y: -1, vis: false })
      }
      this.wNet = text({ y: BAND_Y + BAND_H + 2, h: 24, text_size: 19, color: C_DIM })
      hmUI.createWidget(hmUI.widget.FILL_RECT, { x: MARGIN, y: ROW_Y - 6, w: W - 2 * MARGIN, h: 2, color: C_LINE })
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
      const bigTap = () => {
        if (this.lc) this.forceScreen = !this.forceScreen
        else this.nextFetch = 0
        this.tick(true)
      }
      this.wBig.addEventListener(hmUI.event.CLICK_UP, bigTap)
      this.slots.forEach((sl) => sl.w.addEventListener(hmUI.event.CLICK_UP, bigTap))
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
        this.showBoard(IDLE_GLYPHS) // the real clock's idle face: digits dark, minus lit
        this.wNet.setProperty(hmUI.prop.TEXT, '')
        this.renderRows(null, 0)
        this.setScreen(this.forceScreen)
        this.renderStatus()
        return
      }

      const diff = now - l.t
      this.wName.setProperty(hmUI.prop.TEXT, l.n)
      this.wSub.setProperty(hmUI.prop.TEXT, [l.v, l.p].filter(Boolean).join(' · '))
      this.showBoard(boardGlyphs(diff))
      this.wNet.setProperty(hmUI.prop.COLOR, l.s === 8 ? C_RED : C_DIM)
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
        this.hideBoard()
        this.wBig.setProperty(hmUI.prop.TEXT, 'retry')
        this.wNet.setProperty(hmUI.prop.TEXT, 'tap to try again · is the phone near?')
      } else {
        this.wName.setProperty(hmUI.prop.TEXT, 'Loading launches')
        this.wSub.setProperty(hmUI.prop.TEXT, 'Next Spaceflight via your phone')
        this.showBoard(loadingGlyphs(secs)) // one lit bar walking across a dark board
        this.wNet.setProperty(hmUI.prop.TEXT, secs + ' s · usually about 10 s')
      }
      this.renderRows(null, 0)
      this.setScreen(this.forceScreen)
      this.renderStatus()
    },

    // Point the IMG slots at the glyph sprites, touching only slots whose
    // sprite or position changed (most seconds that's one or two digits).
    showBoard(glyphs) {
      this.wBig.setProperty(hmUI.prop.TEXT, '')
      const lay = layoutBoard(glyphs, BOARD, BOARD_MAXW)
      const m = BOARD[lay.scale]
      // centre the span including the italic lean; small boards sit on the
      // same baseline as the large one, just above the band
      const x0 = Math.floor((W - lay.span) / 2)
      const y = BOARD_TOP + BOARD.L.h - lay.h
      let n = 0
      lay.items.forEach((it) => {
        if (n >= this.slots.length) return
        this.setSlot(this.slots[n++], BOARD.prefix + lay.scale + '_' + it.g + '.png', x0 + it.x - m.margin, y - m.margin)
      })
      for (; n < this.slots.length; n++) this.setSlot(this.slots[n], null)
      // the cap rides just above the windows (the small board sits lower)
      const capY = y - CAP_GAP
      if (capY !== this.capY) {
        this.wCap.setProperty(hmUI.prop.MORE, { x: 4, y: capY, w: W - 8, h: 4 })
        this.capY = capY
      }
      // HOUR / MINUTE / SECOND (and DAY) centred under each digit group, at
      // the cells' unleaned bottom edge where the band is; one label set
      // per scale so the small board's words don't run together
      const words = lay.groups.length === 4 ? LABELS_4 : LABELS_3
      const ls = BOARD.labels[lay.scale]
      const lh = ls.h
      for (let i = 0; i < this.labels.length; i++) {
        const grp = lay.groups[i]
        const word = grp && words[i]
        if (!word) {
          this.setSlot(this.labels[i], null)
          continue
        }
        const a = lay.items[grp[0]]
        const b = lay.items[grp[1]]
        const cx = x0 + (a.x + b.x + b.w) / 2
        const lw = ls.w[word]
        this.setSlot(this.labels[i], BOARD.prefix + ls.prefix + '_' + word + '.png',
          Math.round(cx - lw / 2), BAND_Y + Math.floor((BAND_H - lh) / 2))
      }
    },

    hideBoard() {
      this.slots.forEach((sl) => this.setSlot(sl, null))
      this.labels.forEach((sl) => this.setSlot(sl, null))
    },

    setSlot(sl, src, x, y) {
      if (!src) {
        if (sl.vis) {
          sl.w.setProperty(hmUI.prop.VISIBLE, false)
          sl.vis = false
        }
        return
      }
      if (sl.x !== x || sl.y !== y) {
        sl.w.setProperty(hmUI.prop.MORE, { x: x, y: y })
        sl.x = x
        sl.y = y
      }
      if (sl.src !== src) {
        sl.w.setProperty(hmUI.prop.SRC, src)
        sl.src = src
      }
      if (!sl.vis) {
        sl.w.setProperty(hmUI.prop.VISIBLE, true)
        sl.vis = true
      }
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
