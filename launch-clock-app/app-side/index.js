// Side service (runs inside the phone's Zepp app): pulls the Next Spaceflight
// launch list, resolves rocket and pad names, and attaches the milestone
// timeline for the selected launch from Launch Library 2. The watch gets a
// compact payload and needs no network of its own.
import { BaseSideService } from '@zeppos/zml/base-side'
import { resolveSelection } from '../utils/clock'
import {
  buildLaunches,
  buildTimeline,
  ll2WindowUrl,
  matchLl2
} from './launches'

const NSF = 'https://nextspaceflight.com/api/'
const LOOKUP_TTL = 6 * 3600000 // rocket configs + pads barely change
const TIMELINE_TTL = 30 * 60000 // LL2 allows ~15 anonymous calls an hour
const TIMELINE_RETRY = 5 * 60000

// The phone keeps the watch's launch choice and the last good response, so a
// fresh app launch (or a fetch with no cell signal) still has data. The
// watch itself has no usable persistent storage (see utils/device.js).
function store() {
  try {
    if (typeof settings !== 'undefined' && settings.settingsStorage) return settings.settingsStorage
  } catch (e) {}
  return null
}
function load(key) {
  try {
    const s = store()
    const v = s && s.getItem(key)
    return v ? JSON.parse(v) : null
  } catch (e) {
    return null
  }
}
function save(key, v) {
  try {
    const s = store()
    if (s) s.setItem(key, JSON.stringify(v))
  } catch (e) {}
}

let lookups = null // { at, configs, pads }
const timelines = {} // nsf id -> { at, ok, items, ll2 }

async function getJson(url) {
  const res = await fetch({ url: url, method: 'GET' })
  if (res.status && res.status !== 200) throw new Error('HTTP ' + res.status)
  // NSF serves JSON as text/html, so the body usually arrives as a string
  const body = res.body
  return typeof body === 'string' ? JSON.parse(body) : body
}

async function getLookups(now) {
  if (lookups && now - lookups.at < LOOKUP_TTL) return lookups
  try {
    const [configs, pads] = await Promise.all([
      getJson(NSF + 'configs/'),
      getJson(NSF + 'pads/')
    ])
    lookups = { at: now, configs: configs.list, pads: pads.list }
  } catch (e) {
    if (!lookups) throw e // keep serving stale names if we had them
  }
  return lookups
}

async function getTimeline(launch, now) {
  const c = timelines[launch.i]
  if (c && now - c.at < (c.ok ? TIMELINE_TTL : TIMELINE_RETRY)) return c
  try {
    const data = await getJson(ll2WindowUrl(launch.t))
    const hit = matchLl2(data.results, launch)
    timelines[launch.i] = {
      at: now,
      ok: true,
      items: buildTimeline(hit),
      ll2: hit ? hit.name : null
    }
  } catch (e) {
    // rate-limited or offline: keep the last good timeline, retry soon
    timelines[launch.i] = {
      at: now,
      ok: false,
      items: c ? c.items : [],
      ll2: c ? c.ll2 : null
    }
  }
  return timelines[launch.i]
}

async function getLaunches(params, res) {
  const now = Date.now()
  params = params || {}
  // sel: a launch id, 0 for auto, or null/undefined = "use what you stored"
  let selId = params.sel
  if (selId === null || selId === undefined) selId = load('sel') || 0
  else save('sel', selId)
  try {
    const [list, lk] = await Promise.all([getJson(NSF + 'launches/'), getLookups(now)])
    const launches = buildLaunches(list.list, lk.configs, lk.pads, now, selId, 8)
    const sel = resolveSelection(launches, selId, now)
    let tl = null
    if (sel) {
      const t = await getTimeline(sel, now)
      tl = { i: sel.i, items: t.items, ll2: t.ll2 }
    }
    const out = { now: Date.now(), launches: launches, tl: tl, sel: selId }
    save('last', out)
    res(null, out)
  } catch (e) {
    const last = load('last')
    if (last && last.launches) {
      last.sel = selId
      last.stale = 'offline: ' + ((e && e.message) || e)
      res(null, last)
    } else {
      res(null, { error: 'fetch failed: ' + ((e && e.message) || e) })
    }
  }
}

AppSideService(
  BaseSideService({
    onInit() {},

    onRequest(req, res) {
      // PING answers at once so the watch can measure its clock against the
      // phone's (NTP-synced) clock over a short round trip.
      if (req.method === 'PING') res(null, { now: Date.now() })
      else if (req.method === 'LAUNCHES') getLaunches(req.params, res)
      // CACHED: the last good response, instantly, so the watch has a clock
      // up while LAUNCHES does its slow fetches
      else if (req.method === 'CACHED') {
        const last = load('last')
        if (last && last.launches) {
          const sel = load('sel')
          last.sel = typeof sel === 'number' ? sel : last.sel
          res(null, last)
        } else res(null, { empty: true })
      }
    },

    onRun() {},
    onDestroy() {}
  })
)
