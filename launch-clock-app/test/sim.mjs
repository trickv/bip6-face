// End-to-end simulation under node: the real watch pages and the real side
// service (live Next Spaceflight + LL2 fetches), with @zos/* and ZML mocked.
// Prints the watch's text widgets at moments around T-0, then exercises the
// picker.   TZ=America/New_York node test/sim.mjs [nsf-launch-id]
import { register } from 'node:module'
register('./hooks.mjs', import.meta.url)

const ui = await import('./mocks/ui.mjs')
const router = await import('./mocks/router.mjs')
const display = await import('./mocks/display.mjs')
const { LocalStorage } = await import('./mocks/storage.mjs')

// --- globals the Zepp runtimes provide
let captured = null
globalThis.Page = (def) => { captured = def }
globalThis.AppSideService = (def) => { captured = def }
globalThis.getApp = () => ({ _options: { globalData: {} } })
const nodeFetch = globalThis.fetch
globalThis.fetch = async (o) => {
  const r = await nodeFetch(typeof o === 'string' ? o : o.url)
  return { status: r.status, body: await r.text() }
}
const realNow = Date.now
let shift = 0
Date.now = () => realNow() + shift

await import('../app-side/index.js')
const side = captured
const instance = (def) => Object.assign(Object.create(null), def, {
  request: (req) => new Promise((ok) => side.onRequest(req, (_e, data) => ok(data)))
})

function dump(title, from) {
  console.log('\n┌── ' + title)
  ui.widgets.slice(from).forEach((w) => {
    if (w.type !== 'TEXT' || !w.props.text) return
    const col = '#' + (w.props.color || 0).toString(16).padStart(6, '0')
    console.log('│ y' + String(w.props.y).padStart(3) + ' ' + col + ' ' + (w.props.text_size || '') + 'px  ' + w.props.text)
  })
  console.log('└──')
}

const until = async (fn, ms = 60000) => {
  const t0 = realNow()
  while (!fn()) {
    if (realNow() - t0 > ms) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 100))
  }
}

// --- clock page
await import('../page/index.js')
const page = instance(captured)
const start = ui.widgets.length
page.onInit()
page.build()
await until(() => !page.fetching && page.lc)
dump('first load (auto) · now', start)

const want = +process.argv[2] || 0
const ls = new LocalStorage()
const fl = want ? page.lc.launches.find((l) => l.i === want) : page.lc.launches.find((l) => l.fl)
if (fl) {
  ls.setItem('sel', fl.i)
  page.selId = fl.i
  page.nextFetch = 0
  page.tick(true)
  await until(() => !page.fetching && page.lc.tl && page.lc.tl.i === fl.i)
  for (const el of [-26 * 3600, -1800, -400, -50, -1, 0, 70, 150, 540]) {
    shift = fl.t + el * 1000 - realNow() + 300
    page.nextFetch = Infinity // freeze data; we're time-travelling
    page.tick(true)
    dump(fl.n + ' at T' + (el < 0 ? '' : '+') + el + 's', start)
  }
  console.log('display calls:', display.calls.map((c) => c[0]).join(', '))
}
page.onDestroy()
shift = 0

// --- picker
const before = ui.widgets.length
await import('../page/pick.js')
const pick = instance(captured)
pick.build()
dump('picker', before)
const row = ui.widgets.slice(before).find((w) => w.handlers.length && w.props.text === 'Auto: next launch')
row.handlers[0]()
console.log('tap Auto → sel =', ls.getItem('sel', 'none'), '· nav', router.nav.join(' → '))
process.exit(0)
