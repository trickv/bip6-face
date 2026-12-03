// Smoke test for the data + clock logic under node (no watch needed):
//   node test/smoke.mjs [nsf-launch-id]
// Unit-checks the formatters, then pulls the live Next Spaceflight list and
// the LL2 timeline for one launch (default: the next precise Florida one)
// and prints what the watch would show at a few moments around T-0.
import assert from 'node:assert/strict'
import { shortLabel, buildLaunches, buildTimeline, ll2WindowUrl, matchLl2, parseDuration, parseIso, isPrecise } from '../app-side/launches.js'
import { BOARD_SLOTS, boardGlyphs, layoutBoard, loadingGlyphs, fmtIn, fmtOffset, fmtT, milestoneWindow, resolveSelection, tSeconds } from '../utils/clock.js'
import { BOARD } from '../utils/board.js'

// --- units
assert.equal(parseDuration('-PT38M'), -2280)
assert.equal(parseDuration('PT1M8S'), 68)
assert.equal(parseDuration('P0D'), 0)
assert.equal(parseDuration('PT8M30.5S'), 510.5)
assert.equal(parseDuration('P1DT2H'), 93600)
assert.equal(parseIso('2026-11-30T04:22:05Z'), Date.UTC(2026, 10, 30, 4, 22, 5))
assert.equal(parseIso('2026-11-30T00:22:05-04:00'), Date.UTC(2026, 10, 30, 4, 22, 5))
assert.equal(isPrecise('2026-12-31T23:59:59.000059Z'), false)
assert.equal(isPrecise('2026-12-04T12:55:00Z'), true)
assert.equal(fmtT(-754000), 'T-00:12:34')
assert.equal(fmtT(-500), 'T-00:00:01')
assert.equal(fmtT(0), 'T+00:00:00')
assert.equal(fmtT(68999), 'T+00:01:08')
assert.equal(fmtT(-(2 * 86400 + 3600) * 1000), 'T-2d 01:00:00')
assert.equal(tSeconds(-1), 1)
assert.equal(fmtOffset(-2280), 'T-38:00')
assert.equal(fmtOffset(68), 'T+1:08')
assert.equal(fmtOffset(0), 'T-0')
assert.equal(fmtIn(192000), 'in 3:12')
assert.equal(fmtIn(0), 'now')
const items = [['A', -60], ['B', 0], ['C', 60], ['D', 120], ['E', 180]]
assert.deepEqual(milestoneWindow(items, -100, 4).map((m) => m.label + (m.next ? '*' : '')), ['A*', 'B', 'C', 'D'])
assert.deepEqual(milestoneWindow(items, 10, 4).map((m) => m.label + (m.next ? '*' : '')), ['B', 'C*', 'D', 'E'])
assert.deepEqual(milestoneWindow(items, 999, 4).map((m) => m.label + (m.past ? '.' : '')), ['B.', 'C.', 'D.', 'E.'])
assert.equal(shortLabel('Stage 1 LOX Load'), 'S1 LOX load')
assert.equal(shortLabel('Booster Boostback Burn Startup'), 'Boostback start')
assert.equal(shortLabel('MECO'), 'MECO')
// bulb board
const bg = (ms) => boardGlyphs(ms).map((g) => ({ minus: '-', plus: '+', colon: ':' }[g] || g)).join('')
assert.equal(bg(-754000), '-00:12:34')
assert.equal(bg(-500), '-00:00:01')
assert.equal(bg(0), '+00:00:00')
assert.equal(bg(-(43 * 3600) * 1000), '-43:00:00')
assert.equal(bg(-(99 * 3600 + 3599) * 1000), '-99:59:59')
assert.equal(bg(-100 * 3600 * 1000), '-04:04:00:00')
assert.equal(bg(-(12 * 86400 + 4 * 3600 + 33 * 60 + 10) * 1000), '-12:04:33:10')
assert.equal(bg(5000 * 86400 * 1000).slice(0, 5), '+999:')
for (const ms of [-754000, -(99 * 3600 + 3599) * 1000, -(999 * 86400) * 1000]) {
  const lay = layoutBoard(boardGlyphs(ms), BOARD, 376)
  assert.ok(lay.span <= 376, 'board fits: ' + bg(ms) + ' ' + lay.span)
  assert.ok(boardGlyphs(ms).length <= BOARD_SLOTS, 'fits the IMG slots')
}
assert.equal(boardGlyphs(-(999 * 86400) * 1000).length, BOARD_SLOTS, 'BOARD_SLOTS matches the longest readout')
assert.equal(layoutBoard(boardGlyphs(-754000), BOARD, 376).scale, 'L')
assert.deepEqual(layoutBoard(boardGlyphs(-754000), BOARD, 376).groups, [[1, 2], [4, 5], [7, 8]])
assert.equal(layoutBoard(boardGlyphs(-100 * 3600 * 1000), BOARD, 376).scale, 'S')
assert.equal(layoutBoard(boardGlyphs(-100 * 3600 * 1000), BOARD, 376).groups.length, 4)
assert.equal(loadingGlyphs(0).filter((g) => g === 'dash').length, 1)
console.log('units ok')

// --- live
async function get(url) {
  const r = await fetch(url)
  assert.equal(r.status, 200, url)
  return JSON.parse(await r.text())
}
const NSF = 'https://nextspaceflight.com/api/'
const [list, configs, pads] = await Promise.all([get(NSF + 'launches/'), get(NSF + 'configs/'), get(NSF + 'pads/')])
const now = Date.now()
const want = +process.argv[2] || 0
const launches = buildLaunches(list.list, configs.list, pads.list, now, want, 8)
console.log('\nlaunch list (' + JSON.stringify(launches).length + ' bytes to the watch):')
launches.forEach((l) => console.log(' ', l.i, new Date(l.t).toISOString(), l.fl ? 'FL' : '  ', l.v, '·', l.p, '·', l.n, '· s=' + l.s))
console.log('auto pick:', (resolveSelection(launches, 0, now) || {}).n)

const sel = (want && launches.find((l) => l.i === want)) || launches.find((l) => l.fl) || launches[0]
const ll2 = await get(ll2WindowUrl(sel.t))
const hit = matchLl2(ll2.results, sel)
const tl = buildTimeline(hit)
console.log('\nselected', sel.n, '→ LL2', hit ? hit.name : '(no match)', '·', tl.length, 'milestones')
for (const el of [-3600, -400, -50, 0, 70, 150, 600, 4000]) {
  const win = milestoneWindow(tl, el, 4)
  console.log('\n ', fmtT(el * 1000))
  win.forEach((m) => console.log('    ' + (m.past ? '  ' : m.next ? '> ' : '  ') + m.label.padEnd(22) + (m.next ? fmtIn((m.sec - el) * 1000) : fmtOffset(m.sec))))
}
