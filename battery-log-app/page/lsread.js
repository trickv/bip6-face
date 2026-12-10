// TEMPORARY: does importing @zos/storage work in a page once
// device:os.local_storage is declared, and can it see what the background
// service stored? (If this page comes up blank, it doesn't; swipe back.)
import * as hmUI from '@zos/ui'
import { LocalStorage } from '@zos/storage'

Page({
  build() {
    let msg
    try {
      const ls = new LocalStorage()
      const v = ls.getItem('probe', '')
      ls.setItem('page', 'hello')
      msg = 'storage OK in page\nservice stored: ' + (v || '(nothing)') + '\npage write: ' + ls.getItem('page', '?')
    } catch (e) {
      msg = 'storage threw:\n' + e
    }
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 30, y: 110, w: 330, h: 230, text: msg, text_size: 26, color: 0x50c878,
      align_h: hmUI.align.CENTER_H, text_style: hmUI.text_style.WRAP
    })
  }
})
