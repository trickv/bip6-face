// TEMPORARY probe: can a background service reach the phone? Uses the ZML
// usage real apps rely on: wrap the service in BasePage and call
// this.request(), which goes to the Side Service like a page's request.
import { notify } from '@zos/notification'
import { exit } from '@zos/app-service'
import { BasePage } from '@zeppos/zml/base-page'

function short(e) {
  return ('' + ((e && e.message) || e)).slice(0, 40)
}
function hm() {
  const t = new Date()
  return t.getHours() + ':' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes()
}
function say(title, content) {
  try {
    notify({ title: title, content: content, actions: [] })
  } catch (e) {}
}

AppService(
  BasePage({
    onInit(param) {
      const run = (param || '?') + '@' + hm()
      const t0 = Date.now()
      say('Ping ' + run, 'service started, asking the phone')
      const done = (text) => {
        say('Ping ' + run, text)
        try {
          exit()
        } catch (e) {}
      }
      try {
        this.request({ method: 'PING' }, { timeout: 8000 })
          .then(() => done('phone answered in ' + (Date.now() - t0) + ' ms'))
          .catch((e) => done('no answer: ' + short(e)))
      } catch (e) {
        done('request threw: ' + short(e))
      }
    },
    onDestroy() {}
  })
)
