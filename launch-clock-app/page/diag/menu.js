// TEMPORARY diagnostic launcher: no ZML, only @zos/ui and @zos/router.
// Each button opens a probe page that loads one more layer of the app; a
// probe that comes up blank names the module that kills page loading.
import * as hmUI from '@zos/ui'
import * as router from '@zos/router'

const PROBES = [
  ['1 ZML page', 'page/diag/zml'],
  ['2 ZML + phone ping', 'page/diag/ping'],
  ['3 clock/device libs', 'page/diag/libs'],
  ['4 Launch Clock', 'page/index']
]

Page({
  build() {
    try {
      hmUI.setStatusBarVisible(false)
    } catch (e) {}
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 30, w: 390, h: 40, text: 'diag menu OK', text_size: 28,
      color: 0x50c878, align_h: hmUI.align.CENTER_H
    })
    PROBES.forEach((p, i) => {
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: 40, y: 90 + i * 80, w: 310, h: 64, radius: 16,
        normal_color: 0x1d2a3a, press_color: 0x2d4a6a,
        text: p[0], text_size: 26, color: 0xffffff,
        click_func: () => router.push({ url: p[1] })
      })
    })
  }
})
