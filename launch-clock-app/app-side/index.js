// Side service (runs inside the phone's Zepp app): pulls the Next Spaceflight
// launch list, resolves rocket and pad names, and attaches the milestone
// timeline for the selected launch from Launch Library 2. The watch gets a
// compact payload and needs no network of its own.
import { BaseSideService } from '@zeppos/zml/base-side'
import { resolveSelection } from '../shared/clock'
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
  try {
    const [list, lk] = await Promise.all([getJson(NSF + 'launches/'), getLookups(now)])
    const launches = buildLaunches(list.list, lk.configs, lk.pads, now, params.sel, 8)
    const sel = resolveSelection(launches, params.sel, now)
    let tl = null
    if (sel) {
      const t = await getTimeline(sel, now)
      tl = { i: sel.i, items: t.items, ll2: t.ll2 }
    }
    res(null, { now: Date.now(), launches: launches, tl: tl })
  } catch (e) {
    res(null, { error: 'fetch failed: ' + ((e && e.message) || e) })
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
    },

    onRun() {},
    onDestroy() {}
  })
)
