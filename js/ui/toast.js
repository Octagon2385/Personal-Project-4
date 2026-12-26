// A short message near the top, sometimes with one thing to do about it.
import { $, h } from './dom.js';
import { enter, leave } from './move.js';

let last = null;

export function toast(text, { label = null, act = null, seconds = 4.5 } = {}) {
  if (last) last();
  const element = h('div', { class: 'toast' }, h('p', {}, text));
  let gone = false;
  const close = async () => {
    if (gone) return;
    gone = true;
    window.clearTimeout(timer);
    if (last === close) last = null;
    await leave(element, 'translateY(-14px) scale(0.92)', { duration: 200 });
    element.remove();
  };
  if (label) element.append(h('button', { type: 'button', onclick: () => { close(); act(); } }, label));
  $('#toasts').append(element);
  enter(element, 'translateY(-30px) scale(0.6)', { duration: 640, fade: true });
  const timer = window.setTimeout(close, seconds * 1000);
  last = close;
  return close;
}

export const clearToast = () => { if (last) last(); };
