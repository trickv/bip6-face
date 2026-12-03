// node module hooks for sim.mjs: map Zepp/ZML imports to mocks and let the
// extensionless relative imports zeus accepts resolve to .js files.
const MOCKS = {
  '@zos/ui': 'ui.mjs',
  '@zos/router': 'router.mjs',
  '@zos/storage': 'storage.mjs',
  '@zos/display': 'display.mjs',
  '@zeppos/zml/base-page': 'zml.mjs',
  '@zeppos/zml/base-side': 'zml.mjs'
}
export async function resolve(spec, ctx, next) {
  if (MOCKS[spec]) return { url: new URL('./mocks/' + MOCKS[spec], import.meta.url).href, shortCircuit: true }
  if (spec.startsWith('.') && !/\.[cm]?js$/.test(spec)) return next(spec + '.js', ctx)
  return next(spec, ctx)
}
export async function load(url, ctx, next) {
  // the app's .js files are ES modules without "type": "module"
  if (url.includes('/launch-clock-app/') && url.endsWith('.js')) return next(url, { ...ctx, format: 'module' })
  return next(url, ctx)
}
