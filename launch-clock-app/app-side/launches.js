// Pure data shaping for the side service, kept free of Zepp APIs so
// test/smoke.mjs can run it under node against live API responses.
//
// Sources:
//   Next Spaceflight public API (the launch list and its lookup tables):
//     /api/launches/  {i: id, n: name, l: agency, s: status, t: NET,
//                      r: rocket config id, p: pad id}
//     /api/configs/   rocket configurations ({id, name}); `r` points here
//     /api/pads/      pads ({id, name, location_name})
//   Launch Library 2 for the milestone timeline only: NSF keeps launch
//   timelines behind its signed-in detail endpoint.

// NSF status ids, inferred from the data (only "in flight" seen live once).
export const NSF_STATUS = {
  0: 'TBD',
  1: 'TBC',
  2: 'Go',
  5: 'In flight',
  6: 'Success',
  7: 'Partial fail',
  8: 'Failure'
}

// Imprecise NETs ("sometime in December") come through as 23:59:59 with a
// microsecond tag encoding the precision, e.g. 2026-12-31T23:59:59.000059Z.
// Real launch times have whole seconds and no fraction.
export function isPrecise(t) {
  return typeof t === 'string' && !/\.\d+Z$/.test(t)
}

// QuickJS Date.parse is unreliable for ISO strings with offsets; parse by hand.
export function parseIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.exec(s || '')
  if (!m) return null
  let ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
  if (m[7]) ms += Math.floor(parseFloat(m[7]) * 1000)
  if (m[8] !== 'Z') {
    const tm = /^([+-])(\d{2}):?(\d{2})$/.exec(m[8])
    const off = (+tm[2] * 60 + +tm[3]) * 60000
    ms += tm[1] === '-' ? off : -off
  }
  return ms
}

// ISO 8601 duration as LL2 writes timeline offsets: "-PT38M", "PT1M8S",
// "P0D", "PT8M30.5S", "P1DT2H". Returns seconds (negative = before T-0).
export function parseDuration(s) {
  const m = /^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(s || '')
  if (!m) return null
  const sec = (+(m[2] || 0)) * 86400 + (+(m[3] || 0)) * 3600 + (+(m[4] || 0)) * 60 + parseFloat(m[5] || 0)
  return m[1] ? -sec : sec
}

function indexById(list) {
  const out = {}
  ;(list || []).forEach((o) => {
    out[o.id] = o
  })
  return out
}

function shortVehicle(name) {
  return (name || '').replace(/ Block /, ' B')
}

// Launches worth offering: a precise NET, not long gone. A launch stays in
// the list for `keepMs` after T-0 so the count-up keeps working; the one the
// watch has selected (`keepId`) is kept for half a day.
export function buildLaunches(nsfList, configs, pads, now, keepId, max) {
  max = max || 8
  const keepMs = 2 * 3600000
  const C = indexById(configs)
  const P = indexById(pads)
  const rows = []
  ;(nsfList || []).forEach((x) => {
    if (!isPrecise(x.t) || x.s === 0) return
    const t = parseIso(x.t)
    if (t === null) return
    const age = now - t
    if (age > (x.i === keepId ? 12 * 3600000 : keepMs)) return
    const pad = P[x.p] || {}
    const loc = pad.location_name || ''
    rows.push({
      i: x.i,
      n: x.n,
      v: shortVehicle((C[x.r] || {}).name),
      p: pad.name || '',
      loc: loc,
      fl: /Florida/.test(loc),
      t: t,
      s: x.s
    })
  })
  rows.sort((a, b) => a.t - b.t)
  const out = rows.slice(0, max)
  if (keepId && !out.some((r) => r.i === keepId)) {
    const kept = rows.find((r) => r.i === keepId)
    if (kept) out.push(kept)
  }
  return out
}

// Find the LL2 launch matching an NSF one: closest NET within 6 hours,
// preferring the same rocket. LL2 names read "Falcon 9 Block 5 | CHORUS".
export function matchLl2(results, launch) {
  let best = null
  let bestScore = Infinity
  ;(results || []).forEach((r) => {
    const net = parseIso(r.net)
    if (net === null) return
    const dt = Math.abs(net - launch.t)
    if (dt > 6 * 3600000) return
    const cfg = (r.rocket && r.rocket.configuration) || {}
    const rocket = shortVehicle(cfg.full_name || cfg.name || (r.name || '').split(' | ')[0])
    const score = dt + (rocket && rocket === launch.v ? 0 : 3600000)
    if (score < bestScore) {
      bestScore = score
      best = r
    }
  })
  return best
}

// LL2 milestone names, trimmed to fit a watch row (~16 characters).
const SHORT = [
  [/^Booster Boostback Burn Startup$/, 'Boostback start'],
  [/^Booster Boostback Burn Shutdown$/, 'Boostback end'],
  [/^Entry Burn Startup$/, 'Entry burn start'],
  [/^Entry Burn Shutdown$/, 'Entry burn end'],
  [/^Stage 1 Landing Burn$/, 'Landing burn'],
  [/^Stage 1 Landing$/, 'Landing'],
  [/^Stage (\d) LOX Load$/, 'S$1 LOX load'],
  [/^Stage 2 Separation$/, 'Stage sep'],
  [/^Fairing Separation$/, 'Fairing sep'],
  [/^Payload Separation$/, 'Payload sep'],
  [/^GO for Prop Load$/, 'GO prop load'],
  [/ Separation$/, ' sep'],
  [/ Startup$/, ' start'],
  [/ Shutdown$/, ' end']
]

export function shortLabel(s) {
  for (let i = 0; i < SHORT.length; i++) {
    if (SHORT[i][0].test(s)) return s.replace(SHORT[i][0], SHORT[i][1])
  }
  return s
}

// [[label, seconds from T-0], ...] sorted, duplicates dropped.
export function buildTimeline(ll2Launch) {
  const seen = {}
  const out = []
  ;((ll2Launch && ll2Launch.timeline) || []).forEach((e) => {
    const sec = parseDuration(e.relative_time)
    const label = shortLabel((e.type && (e.type.abbrev || e.type.description)) || '')
    if (sec === null || !label) return
    const key = label + '@' + sec
    if (seen[key]) return
    seen[key] = true
    out.push([label, sec])
  })
  out.sort((a, b) => a[1] - b[1])
  return out.slice(0, 40)
}

export function ll2WindowUrl(t) {
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z')
  return (
    'https://ll.thespacedevs.com/2.3.0/launches/?mode=detailed&limit=5' +
    '&net__gte=' + iso(t - 6 * 3600000) +
    '&net__lte=' + iso(t + 6 * 3600000)
  )
}
