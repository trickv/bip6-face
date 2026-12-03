// probe: does importing @zos/display alone break page loading?
import * as hmUI from '@zos/ui'
import * as mod from '@zos/display'

Page({
  build() {
    let names = ''
    try {
      names = Object.keys(mod).join(', ')
    } catch (e) {
      names = 'keys threw: ' + e
    }
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 20, y: 80, w: 350, h: 320, text: '@zos/display OK\n' + names, text_size: 20,
      color: 0x50c878, align_h: hmUI.align.CENTER_H, text_style: hmUI.text_style.WRAP
    })
  }
})
