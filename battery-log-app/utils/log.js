// Battery readings on the watch, shared by the background service and the
// page. @zos/fs only: @zos/storage blanks pages on the Bip 6.
//   battery.csv  "unix_seconds,percent" per line, oldest first
//   state.json   { runs, lastRun, alarmId, lastError, lastUpload, uploaded }
import * as fs from '@zos/fs'

const LOG = 'battery.csv'
const STATE = 'state.json'
const MAX_LINES = 3000 // ~31 days at one reading per 15 minutes

function readText(path) {
  try {
    const s = fs.readFileSync({ path: path, options: { encoding: 'utf8' } })
    return typeof s === 'string' ? s : ''
  } catch (e) {
    return ''
  }
}

function writeText(path, text) {
  fs.writeFileSync({ path: path, data: text, options: { encoding: 'utf8' } })
}

export function readReadings() {
  return readText(LOG)
    .split('\n')
    .filter(Boolean)
    .map((l) => l.split(',').map(Number))
    .filter((r) => r.length === 2 && r[0] > 0 && r[1] >= 0)
}

export function appendReading(t, pct) {
  const rows = readReadings()
  // never log the same second twice (service and page can both record)
  if (rows.length && rows[rows.length - 1][0] === t) return rows.length
  rows.push([t, pct])
  const keep = rows.slice(-MAX_LINES)
  writeText(LOG, keep.map((r) => r.join(',')).join('\n') + '\n')
  return keep.length
}

// Drop readings the server has acknowledged (everything up to `t`).
export function dropUpTo(t) {
  const keep = readReadings().filter((r) => r[0] > t)
  writeText(LOG, keep.length ? keep.map((r) => r.join(',')).join('\n') + '\n' : '')
  return keep.length
}

export function readState() {
  try {
    return JSON.parse(readText(STATE) || '{}')
  } catch (e) {
    return {}
  }
}

export function writeState(patch) {
  const s = Object.assign(readState(), patch)
  writeText(STATE, JSON.stringify(s))
  return s
}
