// Side service (runs inside the phone's Zepp app): pulls the Next Spaceflight
// launch list and resolves rocket and pad names (LAUNCHES), and separately
// fetches the milestone timeline for one launch from Launch Library 2
// (TIMELINE), so the countdown never waits on LL2. The watch gets compact
// payloads and needs no network of its own.
import { BaseSideService } from '@zeppos/zml/base-side'
import { resolveSelection } from '../utils/clock'
import {
  buildLaunches,
  buildTimeline,
  ll2WindowUrl,
  matchLl2
} from './launches'

const NSF = 'https://nextspaceflight.com/api/'
const LOOKUP_TTL = 7 * 86400000 // rocket config + pad names barely change
const FETCH_TIMEOUT = 20000 // give up on a stalled download (crowded cell sites)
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

let lookups = null // { at, configs: [{id, name}], pads: [{id, name, location_name}] }
const timelines = {} // nsf id -> { at, ok, items, ll2 }

function withTimeout(p, ms, what) {
  if (typeof setTimeout === 'undefined') return p
  return Promise.race([
    p,
    new Promise((_, reject) => setTimeout(() => reject(new Error(what + ' timed out')), ms))
  ])
}

async function getJson(url) {
  const res = await withTimeout(fetch({ url: url, method: 'GET' }), FETCH_TIMEOUT, 'download')
  if (res.status && res.status !== 200) throw new Error('HTTP ' + res.status)
  // NSF serves JSON as text/html, so the body usually arrives as a string
  const body = res.body
  return typeof body === 'string' ? JSON.parse(body) : body
}

// Rocket and pad names: kept in memory and saved on the phone as compact
// id -> name maps for a week, so a normal start downloads only the schedule.
function unpackLookups(o) {
  return {
    at: o.at,
    configs: Object.keys(o.cfg).map((k) => ({ id: +k, name: o.cfg[k] })),
    pads: Object.keys(o.pad).map((k) => ({ id: +k, name: o.pad[k][0], location_name: o.pad[k][1] }))
  }
}

async function getLookups(now, force) {
  if (!force && lookups && now - lookups.at < LOOKUP_TTL) return lookups
  if (!force && !lookups) {
    const saved = load('lookups')
    if (saved && saved.cfg && now - saved.at < LOOKUP_TTL) {
      lookups = unpackLookups(saved)
      return lookups
    }
  }
  try {
    const [configs, pads] = await Promise.all([
      getJson(NSF + 'configs/'),
      getJson(NSF + 'pads/')
    ])
    const packed = { at: now, cfg: {}, pad: {} }
    configs.list.forEach((c) => {
      packed.cfg[c.id] = c.name
    })
    pads.list.forEach((p) => {
      packed.pad[p.id] = [p.name, p.location_name]
    })
    save('lookups', packed)
    lookups = unpackLookups(packed)
  } catch (e) {
    if (!lookups) throw e // keep serving stale names if we had them
  }
  return lookups
}

async function getTimeline(launch, now) {
  let c = timelines[launch.i]
  if (!c) {
    const saved = load('tl') // the last timeline survives a side-service restart
    if (saved && saved.i === launch.i) c = timelines[launch.i] = saved
  }
  if (c && now - c.at < (c.ok ? TIMELINE_TTL : TIMELINE_RETRY)) return c
  try {
    const data = await getJson(ll2WindowUrl(launch.t))
    const hit = matchLl2(data.results, launch)
    timelines[launch.i] = {
      i: launch.i,
      at: now,
      ok: true,
      items: buildTimeline(hit),
      ll2: hit ? hit.name : null
    }
    save('tl', timelines[launch.i])
  } catch (e) {
    // rate-limited or offline: keep the last good timeline, retry soon
    timelines[launch.i] = {
      i: launch.i,
      at: now,
      ok: false,
      items: c ? c.items : [],
      ll2: c ? c.ll2 : null
    }
  }
  return timelines[launch.i]
}

// The schedule only: the watch shows the countdown as soon as this lands and
// asks for the milestones with TIMELINE. `ms` is how long the phone took.
async function getLaunches(params, res) {
  const now = Date.now()
  params = params || {}
  // sel: a launch id, 0 for auto, or null/undefined = "use what you stored"
  let selId = params.sel
  if (selId === null || selId === undefined) selId = load('sel') || 0
  else save('sel', selId)
  try {
    let [list, lk] = await Promise.all([getJson(NSF + 'launches/'), getLookups(now)])
    let launches = buildLaunches(list.list, lk.configs, lk.pads, now, selId, 8)
    if (launches.some((l) => !l.v || !l.p) && now - lk.at > 3600000) {
      // a rocket or pad newer than the saved names: refresh them once
      lk = await getLookups(now, true)
      launches = buildLaunches(list.list, lk.configs, lk.pads, now, selId, 8)
    }
    const sel = resolveSelection(launches, selId, now)
    const c = sel && (timelines[sel.i] || load('tl'))
    const tl = c && sel && c.i === sel.i ? { i: c.i, items: c.items, ll2: c.ll2 } : null
    const out = { now: Date.now(), launches: launches, tl: tl, sel: selId, ms: Date.now() - now }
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

// TIMELINE {i, t, v}: milestones for one launch; also folded into the saved
// last response so the next CACHED start has them.
async function getTimelineFor(params, res) {
  const now = Date.now()
  try {
    const t = await getTimeline({ i: params.i, t: params.t, v: params.v }, now)
    const tl = { i: params.i, items: t.items, ll2: t.ll2 }
    const last = load('last')
    if (last && last.launches) {
      last.tl = tl
      save('last', last)
    }
    res(null, tl)
  } catch (e) {
    res(null, { error: 'timeline failed: ' + ((e && e.message) || e) })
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
      else if (req.method === 'TIMELINE') getTimelineFor(req.params, res)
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
