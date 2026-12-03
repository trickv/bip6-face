export const nav = []
export function replace(o) { nav.push(o.url) }
export function push(o) { nav.push(o.url) }
export function back() { nav.push('back') }
