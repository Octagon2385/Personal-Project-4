// Moving things on the page. Anything with glass behind it can move too: the glass follows.

const still = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => still.matches;
export const onCalmChange = (listen) => still.addEventListener('change', listen);
export const wait = (ms) => new Promise((resolve) => { window.setTimeout(resolve, ms); });

let easing = '';
export function springy() {
  easing ||= getComputedStyle(document.documentElement).getPropertyValue('--spring').trim() || 'ease-out';
  return easing;
}

const finished = (animation) => animation.finished.catch(() => {});

// Brings an element in from a transform to its own place.
export function enter(element, from, { delay = 0, duration = 760, fade = false } = {}) {
  if (calm()) return finished(element.animate({ opacity: [0, 1] }, { duration: 160 }));
  const frames = { transform: [from, 'none'] };
  if (fade) frames.opacity = [0, 1];
  return finished(element.animate(frames, { duration, delay, easing: springy(), fill: 'backwards' }));
}

export async function leave(element, to, { duration = 240, delay = 0 } = {}) {
  if (element.hidden || !element.offsetParent && getComputedStyle(element).position !== 'fixed') return;
  const frames = calm() ? { opacity: [1, 0] } : { transform: ['none', to], opacity: [1, 0] };
  await finished(element.animate(frames, { duration: calm() ? 120 : duration, delay, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)', fill: 'forwards' }));
}

// Lets an element be placed by its styles again after leave().
export const release = (element) => element.getAnimations().forEach((animation) => animation.cancel());

// Changes something, then slides the element from its old size to its new one.
export function resize(element, change) {
  const before = element.getBoundingClientRect().width;
  release(element); // or the size below would be one it is still passing through
  change();
  const after = element.getBoundingClientRect().width;
  if (calm() || !before || Math.abs(before - after) < 1) return;
  element.animate({ width: [`${before}px`, `${after}px`], overflow: ['clip', 'clip'] }, { duration: 620, easing: springy() });
}
