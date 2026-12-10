// Battery readings come from the GLX Gears watch face, which appends
// "unix_seconds,percent" to battery.csv in its own /data on each wake (a
// Zepp app service on the Bip 6 can run but can't write files). This app
// reads that file by the face's appId and remembers what it has uploaded.
import * as fs from '@zos/fs'

export const FACE_APP_ID = 25080701
const FACE_LOG = 'battery.csv'
const SENT = 'sent.txt' // newest timestamp the server has acknowledged
const MANUAL = 'manual.csv' // samples taken with the Sample button

// null if the file can't be opened (face not installed / not logging yet)
export function readFaceLog() {
  let fd = -1
  try {
    fd = fs.openSync({ path: FACE_LOG, flag: fs.O_RDONLY, options: { appId: FACE_APP_ID } })
  } catch (e) {
    return null
  }
  if (typeof fd !== 'number' || fd < 0) return null
  let text = ''
  try {
    const buf = new ArrayBuffer(4096)
    const view = new Uint8Array(buf)
    for (;;) {
      const n = fs.readSync({ fd: fd, buffer: buf })
      if (!n || n <= 0) break
      for (let i = 0; i < n; i++) text += String.fromCharCode(view[i])
      if (n < buf.byteLength) break
    }
  } catch (e) {}
  try {
    fs.closeSync({ fd: fd })
  } catch (e) {}
  return text
    .split('\n')
    .map((l) => l.split(',').map(Number))
    .filter((r) => r.length === 2 && r[0] > 1.7e9 && r[1] >= 0 && r[1] <= 100)
}

export function readSent() {
  try {
    const s = fs.readFileSync({ path: SENT, options: { encoding: 'utf8' } })
    return Number(s) || 0
  } catch (e) {
    return 0
  }
}

export function writeSent(t) {
  try {
    fs.writeFileSync({ path: SENT, data: String(t), options: { encoding: 'utf8' } })
  } catch (e) {}
}

// Manual samples live in this app's own /data (pages can write; only the
// background service couldn't).
export function readManual() {
  try {
    const s = fs.readFileSync({ path: MANUAL, options: { encoding: 'utf8' } })
    return (typeof s === 'string' ? s : '')
      .split('\n')
      .map((l) => l.split(',').map(Number))
      .filter((r) => r.length === 2 && r[0] > 1.7e9)
  } catch (e) {
    return []
  }
}

export function appendManual(t, pct) {
  // keep the last ~2000 samples; older ones were uploaded long ago
  const rows = readManual().concat([[t, pct]]).slice(-2000)
  fs.writeFileSync({ path: MANUAL, data: rows.map((r) => r.join(',')).join('\n') + '\n', options: { encoding: 'utf8' } })
}
