export const calls = []
const rec = (n) => (o) => { calls.push([n, o]); return 0 }
export const setPageBrightTime = rec('setPageBrightTime')
export const resetPageBrightTime = rec('resetPageBrightTime')
export const pauseDropWristScreenOff = rec('pauseDropWristScreenOff')
export const resetDropWristScreenOff = rec('resetDropWristScreenOff')
export const setWakeUpRelaunch = rec('setWakeUpRelaunch')
