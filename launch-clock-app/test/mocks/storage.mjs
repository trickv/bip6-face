const m = new Map()
export class LocalStorage {
  setItem(k, v) { m.set(k, v) }
  getItem(k, d) { return m.has(k) ? m.get(k) : d }
  removeItem(k) { m.delete(k) }
  clear() { m.clear() }
}
