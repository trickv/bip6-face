// Side service (runs in the phone's Zepp app): forwards battery readings from
// the watch to the watch-battery server on yellow. Credentials live in the
// gitignored config.js (template: config.example.js); this repo is public.
import { BaseSideService } from '@zeppos/zml/base-side'
import { INGEST_URL, INGEST_USER, INGEST_PASS, DEVICE } from './config'

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function base64(s) {
  let out = ''
  for (let i = 0; i < s.length; i += 3) {
    const a = s.charCodeAt(i)
    const b = s.charCodeAt(i + 1)
    const c = s.charCodeAt(i + 2)
    const n = (a << 16) | ((b || 0) << 8) | (c || 0)
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] +
      (isNaN(b) ? '=' : B64[(n >> 6) & 63]) + (isNaN(c) ? '=' : B64[n & 63])
  }
  return out
}

async function upload(params, res) {
  try {
    const response = await fetch({
      url: INGEST_URL,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Basic ' + base64(INGEST_USER + ':' + INGEST_PASS)
      },
      body: JSON.stringify({ device: DEVICE, readings: (params && params.readings) || [] })
    })
    const body = typeof response.body === 'string' ? JSON.parse(response.body) : response.body
    if (response.status !== 200 || !body || !body.ok) {
      res(null, { error: 'HTTP ' + response.status + (body && body.error ? ': ' + body.error : '') })
      return
    }
    res(null, body)
  } catch (e) {
    res(null, { error: 'upload failed: ' + ((e && e.message) || e) })
  }
}

AppSideService(
  BaseSideService({
    onInit() {},
    onRequest(req, res) {
      if (req.method === 'UPLOAD') upload(req.params, res)
      // PING: used by the background-service probe to test a round trip
      else if (req.method === 'PING') res(null, { now: Date.now() })
    },
    onRun() {},
    onDestroy() {}
  })
)
