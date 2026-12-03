// Clock logic shared by the watch page and the side service; no Zepp APIs,
// so test/smoke.mjs covers it under node.

// Auto mode follows the next launch, but holds on to one for an hour after
// T-0 so the count-up and milestones stay on screen through the flight.
export const AUTO_HOLD_MS = 3600000

export function autoPick(launches, now) {
  for (let i = 0; i < (launches || []).length; i++) {
    if (launches[i].t > now - AUTO_HOLD_MS) return launches[i]
  }
  return null
}

// A manual pick sticks until the launch is 6 hours gone.
export function resolveSelection(launches, selId, now) {
  if (selId) {
    const l = (launches || []).find((x) => x.i === selId)
    if (l && now - l.t < 6 * 3600000) return l
  }
  return autoPick(launches, now)
}

function two(n) {
  return n < 10 ? '0' + n : '' + n
}

// Whole seconds on the T-minus/T-plus clock. Before T-0 the clock rounds up
// (it reads T-00:00:01 until the instant of T-0); from T-0 it rounds down,
// so T+00:00:00 shows for the first second of flight.
export function tSeconds(diffMs) {
  return diffMs < 0 ? Math.ceil(-diffMs / 1000) : Math.floor(diffMs / 1000)
}

// "T-00:12:34", "T+00:01:08", "T-2d 04:12:34"
export function fmtT(diffMs) {
  const sign = diffMs < 0 ? 'T-' : 'T+'
  let s = tSeconds(diffMs)
  const d = Math.floor(s / 86400)
  s -= d * 86400
  const hms = two(Math.floor(s / 3600)) + ':' + two(Math.floor((s % 3600) / 60)) + ':' + two(s % 60)
  return sign + (d ? d + 'd ' : '') + hms
}

// Compact offset for milestone rows: "T-38:00", "T+2:13", "T-0", "T+1:02:30"
export function fmtOffset(sec) {
  if (sec === 0) return 'T-0'
  const sign = sec < 0 ? 'T-' : 'T+'
  let s = Math.round(Math.abs(sec))
  const h = Math.floor(s / 3600)
  s -= h * 3600
  const m = Math.floor(s / 60)
  s -= m * 60
  return sign + (h ? h + ':' + two(m) : '' + m) + ':' + two(s)
}

// Countdown to a milestone: "in 3:12", "in 1:02:00", "now"
export function fmtIn(ms) {
  let s = Math.ceil(ms / 1000)
  if (s <= 0) return 'now'
  const h = Math.floor(s / 3600)
  s -= h * 3600
  const m = Math.floor(s / 60)
  s -= m * 60
  return 'in ' + (h ? h + ':' + two(m) : '' + m) + ':' + two(s)
}

// Which `rows` milestones to show at elapsed time `el` (seconds from T-0,
// negative before liftoff): the most recent one passed, then the upcoming
// ones. Returns [{label, sec, past, next}].
export function milestoneWindow(items, el, rows) {
  items = items || []
  let firstFuture = items.length
  for (let i = 0; i < items.length; i++) {
    if (items[i][1] > el) {
      firstFuture = i
      break
    }
  }
  let start = Math.max(0, firstFuture - 1)
  start = Math.max(0, Math.min(start, items.length - rows))
  const out = []
  for (let i = start; i < Math.min(items.length, start + rows); i++) {
    out.push({
      label: items[i][0],
      sec: items[i][1],
      past: i < firstFuture,
      next: i === firstFuture
    })
  }
  return out
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function fmtClock(d) {
  return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds())
}

// "Wed 4 Dec 12:55" in the watch's local time
export function fmtNet(ms) {
  const d = new Date(ms)
  return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' +
    two(d.getHours()) + ':' + two(d.getMinutes())
}
