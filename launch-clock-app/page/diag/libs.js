// probe 3: my shared modules, no ZML
import * as hmUI from '@zos/ui'
import { fmtT, fmtNet } from '../../shared/clock'
import { storage, dcall } from '../../shared/device'

Page({
  build() {
    let msg
    try {
      storage.setItem('diag', 'x')
      msg = 'probe 3 OK\n' + fmtT(-754000) + '\n' + fmtNet(Date.now()) + '\nstorage ' + storage.getItem('diag', '?') +
        '\nbright ' + dcall('setPageBrightTime', { brightTime: 20000 })
    } catch (e) {
      msg = 'probe 3 page OK, call threw:\n' + e
    }
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 20, y: 100, w: 350, h: 260, text: msg, text_size: 26,
      color: 0x50c878, align_h: hmUI.align.CENTER_H, text_style: hmUI.text_style.WRAP
    })
  }
})
