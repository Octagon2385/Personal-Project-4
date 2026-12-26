// The bar along the top: back, a title that says what to do now, and one more button.
import { $, icon } from './dom.js';
import { enter, resize } from './move.js';

const title = $('#title');
const words = $('.title__text');
const button = $('#action');
let act = null;

export function setTitle(...parts) {
  const text = parts.map((part) => (typeof part === 'string' ? part : part.textContent)).join('');
  if (words.dataset.now === text) return;
  words.dataset.now = text;
  resize(title, () => {
    words.replaceChildren(...parts);
    title.classList.remove('long');
    const room = title.parentElement.clientWidth - 2 * (button.offsetWidth + 8);
    title.classList.toggle('long', title.offsetWidth > room);
  });
  enter(words, 'translateY(7px) scale(0.96)', { duration: 420, fade: true });
}

export function setAction(name, label, run) {
  act = run;
  button.replaceChildren(...(name ? [icon(name)] : []));
  button.hidden = false;
  if (label) button.setAttribute('aria-label', label); else button.removeAttribute('aria-label');
  button.disabled = !name;
  // The glass goes away with the button, but its room stays, so the title keeps its place.
  if (name) button.dataset.glass = 'button'; else delete button.dataset.glass;
}

button.addEventListener('click', () => { if (act) act(); });
