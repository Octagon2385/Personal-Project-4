// An amount whose digits roll like the wheels of a counter.
import { h } from './dom.js';

const digit = () => h('span', { class: 'roll__digit' }, h('span', { style: { '--n': 0 } }, Array.from({ length: 10 }, (_, n) => h('i', {}, String(n)))));
const isDigit = (letter) => letter >= '0' && letter <= '9';

export function roll(element, text) {
  let [wheels, spoken] = element.children;
  if (!wheels) {
    wheels = h('span', { class: 'roll', 'aria-hidden': 'true' });
    spoken = h('span', { class: 'unseen' });
    element.append(wheels, spoken);
  }
  if (spoken.textContent === text) return;
  spoken.textContent = text;
  element.dataset.text = text;
  const letters = [...text];
  // Lined up from the right, so tens stay tens when the amount grows.
  while (wheels.children.length > letters.length) wheels.firstElementChild.remove();
  while (wheels.children.length < letters.length) wheels.prepend(h('span'));
  letters.forEach((letter, i) => {
    let wheel = wheels.children[i];
    if (wheel.classList.contains('roll__digit') !== isDigit(letter) || (!isDigit(letter) && !wheel.dataset.mark)) {
      const next = isDigit(letter) ? digit() : h('span', { 'data-mark': 'yes' });
      wheel.replaceWith(next);
      wheel = next;
    }
    if (!isDigit(letter)) wheel.textContent = letter;
  });
  void wheels.offsetWidth; // so new wheels start from zero instead of jumping
  letters.forEach((letter, i) => { if (isDigit(letter)) wheels.children[i].firstElementChild.style.setProperty('--n', letter); });
}
