// probe 2: ZML BasePage + a request round trip to the side service
import * as hmUI from '@zos/ui'
import { BasePage } from '@zeppos/zml/base-page'

Page(
  BasePage({
    build() {
      const t = hmUI.createWidget(hmUI.widget.TEXT, {
        x: 20, y: 120, w: 350, h: 200, text: 'probe 2 OK\npinging phone…', text_size: 26,
        color: 0x50c878, align_h: hmUI.align.CENTER_H, text_style: hmUI.text_style.WRAP
      })
      const t0 = Date.now()
      try {
        this.request({ method: 'PING' })
          .then((r) => t.setProperty(hmUI.prop.TEXT, 'probe 2 OK\nphone answered in ' + (Date.now() - t0) + ' ms\nclock diff ' + (r && r.now ? r.now - Date.now() : '?') + ' ms'))
          .catch((e) => t.setProperty(hmUI.prop.TEXT, 'probe 2: page OK\nping failed: ' + e))
      } catch (e) {
        t.setProperty(hmUI.prop.TEXT, 'probe 2: page OK\nrequest threw: ' + e)
      }
    }
  })
)
