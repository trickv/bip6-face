export const widgets = []
export const widget = { TEXT: 'TEXT', FILL_RECT: 'FILL_RECT', IMG: 'IMG', BUTTON: 'BUTTON' }
export const prop = { TEXT: 'text', COLOR: 'color', MORE: 'more', SRC: 'src', VISIBLE: 'visible' }
export const align = { LEFT: 'L', RIGHT: 'R', CENTER_H: 'C', CENTER_V: 'V' }
export const text_style = { NONE: 0, ELLIPSIS: 1, WRAP: 2 }
export const event = { CLICK_UP: 'click' }
export function setStatusBarVisible() {}
export function createWidget(type, props) {
  const w = {
    type, props: { visible: true, ...props }, handlers: [],
    setProperty(p, v) { if (p === 'more') Object.assign(this.props, v); else this.props[p] = v },
    addEventListener(_e, fn) { this.handlers.push(fn) }
  }
  widgets.push(w)
  return w
}
