// probe 1: ZML BasePage wrapper, nothing else
import * as hmUI from '@zos/ui'
import { BasePage } from '@zeppos/zml/base-page'

Page(
  BasePage({
    build() {
      hmUI.createWidget(hmUI.widget.TEXT, {
        x: 20, y: 150, w: 350, h: 100, text: 'probe 1 OK\nZML BasePage loads', text_size: 28,
        color: 0x50c878, align_h: hmUI.align.CENTER_H, text_style: hmUI.text_style.WRAP
      })
    }
  })
)
