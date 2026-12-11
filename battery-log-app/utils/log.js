// Battery readings kept on the watch, all in this app's own /data:
//   battery.csv  "unix_seconds,percent" lines appended by the background
//                service (app-service/logger.js) about every 15 minutes
//   manual.csv   samples taken with the Sample button
//   sent.txt     newest timestamp the server has acknowledged
//   alarm.txt    id of the repeating alarm that wakes the logger
//   sent_face.txt  newest watch-face reading the server has acknowledged
// The GLX Gears watch face also logs the battery on each wake, into its own
// data directory; a relative path from this app's /data reaches it
// (js_watchfaces/data/<face appId as 8 hex digits>/).
import * as fs from '@zos/fs'

const OWN_LOG = 'battery.csv'
const MANUAL = 'manual.csv'
const SENT = 'sent.txt'
const ALARM = 'alarm.txt'
const SENT_FACE = 'sent_face.txt'
const FACE_LOG = '../../../js_watchfaces/data/017EB37D/battery.csv'

function readText(path) {
  try {
    const s = fs.readFileSync({ path: path, options: { encoding: 'utf8' } })
    return typeof s === 'string' ? s : ''
  } catch (e) {
    return ''
  }
}
function writeText(path, text) {
  try {
    fs.writeFileSync({ path: path, data: text, options: { encoding: 'utf8' } })
  } catch (e) {}
}
function parseRows(text) {
  return text
    .split('\n')
    .map((l) => l.split(',').map(Number))
    .filter((r) => r.length === 2 && r[0] > 1.7e9 && r[1] >= 0 && r[1] <= 100)
}
function joinRows(rows) {
  return rows.length ? rows.map((r) => r.join(',')).join('\n') + '\n' : ''
}

export function readOwnLog() {
  return parseRows(readText(OWN_LOG))
}

// Drop uploaded rows once the file has grown (a page may write at any time;
// the service only appends, and does not run while a page is open).
export function compactOwnLog(sent) {
  const rows = readOwnLog()
  if (rows.length < 200) return
  writeText(OWN_LOG, joinRows(rows.filter((r) => r[0] > sent)))
}

export function readManual() {
  return parseRows(readText(MANUAL))
}

export function appendManual(t, pct) {
  writeText(MANUAL, joinRows(readManual().concat([[t, pct]]).slice(-2000)))
}

export function readSent() {
  return Number(readText(SENT)) || 0
}
export function writeSent(t) {
  writeText(SENT, String(t))
}
export function readAlarmId() {
  return Number(readText(ALARM)) || 0
}
export function writeAlarmId(id) {
  writeText(ALARM, String(id))
}

export function readFaceLog() {
  return parseRows(readText(FACE_LOG))
}
export function readSentFace() {
  return Number(readText(SENT_FACE)) || 0
}
export function writeSentFace(t) {
  writeText(SENT_FACE, String(t))
}
