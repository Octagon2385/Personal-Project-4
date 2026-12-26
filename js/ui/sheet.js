// The sheet that slides up from the bottom. There is only one, and each use fills it anew.
import { $ } from './dom.js';
import { calm, enter } from './move.js';

const sheet = $('#sheet');
const title = $('#sheet-title');
const body = $('#sheet-body');
let closed = null;

export function openSheet(heading, content, whenClosed = null) {
  title.textContent = heading;
  body.replaceChildren(...[content].flat());
  body.scrollTop = 0;
  closed = whenClosed;
  if (sheet.open) return;
  sheet.classList.remove('closing');
  sheet.showModal();
  title.focus({ preventScroll: true });
  enter(sheet, 'translateY(105%)', { duration: 680 });
}

export const sheetOpen = () => sheet.open;
export const setSheetTitle = (heading) => { title.textContent = heading; };

export async function closeSheet(from = 0) {
  if (!sheet.open || sheet.classList.contains('closing')) return;
  sheet.classList.add('closing');
  if (!calm()) await sheet.animate({ transform: [`translateY(${from}px)`, 'translateY(105%)'] }, { duration: 230, easing: 'cubic-bezier(0.4, 0, 0.9, 0.6)' }).finished.catch(() => {});
  sheet.close();
  sheet.classList.remove('closing');
  sheet.style.transform = '';
  const then = closed;
  closed = null;
  if (then) then();
}

$('#sheet-close').addEventListener('click', () => closeSheet());
sheet.addEventListener('cancel', (event) => { event.preventDefault(); closeSheet(); });
sheet.addEventListener('click', (event) => {
  const box = sheet.getBoundingClientRect();
  if (event.target === sheet && (event.clientY < box.top || event.clientX < box.left || event.clientX > box.right)) closeSheet();
});

// Pull it down to put it away.
let pull = null;
sheet.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.sheet__grip, .sheet__head') || event.target.closest('button')) return;
  pull = { from: event.clientY, at: event.clientY, time: event.timeStamp, speed: 0 };
  sheet.setPointerCapture(event.pointerId);
});
sheet.addEventListener('pointermove', (event) => {
  if (!pull) return;
  pull.speed = (event.clientY - pull.at) / Math.max(1, event.timeStamp - pull.time);
  pull.at = event.clientY;
  pull.time = event.timeStamp;
  const far = pull.at - pull.from;
  // Pulling up stretches a little and gives way less and less.
  sheet.style.transform = `translateY(${far > 0 ? far : -Math.sqrt(-far) * 1.6}px)`;
});
const letGo = () => {
  if (!pull) return;
  const far = pull.at - pull.from;
  const { speed } = pull;
  pull = null;
  if (far > 110 || (far > 20 && speed > 0.55)) { closeSheet(far); return; }
  const from = sheet.style.transform;
  sheet.style.transform = '';
  if (from) enter(sheet, from, { duration: 520 });
};
sheet.addEventListener('pointerup', letGo);
sheet.addEventListener('pointercancel', letGo);
