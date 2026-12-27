// Starts everything, and moves between screens.
import { language, setLanguage, t, translatePage } from './i18n.js';
import { app } from './context.js';
import * as feel from './feel.js';
import { World } from './glass/world.js';
import { unpack } from './share.js';
import { bills, saveBill, saveSettings, settings, loadPhoto } from './store.js';
import { openPhoto } from './scan/reader.js';
import * as check from './screens/check.js';
import * as home from './screens/home.js';
import * as people from './screens/people.js';
import * as pour from './screens/pour.js';
import * as read from './screens/read.js';
import * as settle from './screens/settle.js';
import { $, icon } from './ui/dom.js';
import { calm, onCalmChange } from './ui/move.js';
import { closeSheet, sheetOpen } from './ui/sheet.js';
import { clearToast, toast } from './ui/toast.js';

const root = document.documentElement;
const screens = { home, read, check, people, pour, settle };
const KEPT = ['check', 'people', 'pour', 'settle']; // steps a bill can be left at and picked up again

const world = new World($('#table'), $('#glass'));
app.world = world;
world.calm = calm();
onCalmChange(() => { world.calm = calm(); world.wake(); });

/* ---------- Moving between screens ---------- */

let step = null;
let turn = 0;

async function show(next, options = {}) {
  turn += 1;
  const mine = turn;
  const before = step;
  step = next;
  clearToast();
  if (before) await screens[before].leave(next);
  else if (next !== 'home') $('#home').hidden = true; // opened from a link, or after a reload
  root.classList.remove('opening');
  if (mine !== turn) return;
  root.dataset.step = next;
  $('#head').hidden = next === 'home';
  if (app.bill && KEPT.includes(next)) { app.bill.step = next; app.save(); }
  await screens[next].enter(before, options);
  if (mine === turn && next !== 'home' && !document.activeElement?.closest('main, dialog')) $('#title').focus({ preventScroll: true });
}

app.go = (next, { replace = false, ...options } = {}) => {
  // Reading is a passing step, so going back skips it.
  const instead = replace || step === 'read';
  history[instead ? 'replaceState' : 'pushState']({ step: next, bill: app.bill?.id }, '', location.pathname + location.search);
  show(next, options);
};

window.addEventListener('popstate', ({ state }) => {
  if (sheetOpen()) closeSheet();
  if ($('#camera').open) $('#camera').close();
  let next = state?.step || 'home';
  if (KEPT.includes(next) && state.bill !== app.bill?.id) {
    app.bill = bills().find(({ id }) => id === state.bill) || null;
    app.photo = null;
  }
  if (next === 'read' || (KEPT.includes(next) && !app.bill)) next = 'home';
  if ((next === 'pour' || next === 'settle') && app.bill.people.length < 1) next = 'people';
  if (next === 'home') app.guest = false;
  show(next);
});

$('#back').addEventListener('click', () => {
  // Opened straight from a link or after a reload, there may be nothing to go back to.
  if (history.state?.step && !app.guest && history.length > 1) history.back();
  else { app.guest = false; app.go('home', { replace: true }); }
});

/* ---------- Keeping the bill ---------- */

let saving = 0;
const saveNow = () => {
  window.clearTimeout(saving);
  if (app.bill && !app.guest) saveBill(app.bill);
};
app.save = () => { window.clearTimeout(saving); saving = window.setTimeout(saveNow, 200); };
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

/* ---------- Light, sound and tilt ---------- */

function setLight(night, instant) {
  root.dataset.light = night ? 'night' : 'day';
  if (instant) world.night.jump(night ? 1 : 0); else world.night.target = night ? 1 : 0;
  $('meta[name="theme-color"]').content = night ? '#10173a' : '#b7cffb';
  $('#light').replaceChildren(icon(night ? 'sun' : 'candle'));
  $('#light').setAttribute('aria-label', night ? t('Switch to lunch light') : t('Switch to dinner light'));
  world.ink();
}
const phoneDark = matchMedia('(prefers-color-scheme: dark)');
setLight(root.dataset.light === 'night', true);
phoneDark.addEventListener('change', () => { if (settings.light === 'auto') setLight(phoneDark.matches); });
$('#light').addEventListener('click', () => {
  const night = root.dataset.light !== 'night';
  saveSettings({ light: night === phoneDark.matches ? 'auto' : night ? 'night' : 'day' });
  setLight(night);
  feel.tick();
  feel.buzz();
});

function setSound(on) {
  feel.sound.on = on;
  $('#sound').setAttribute('aria-pressed', String(on));
  $('#sound').replaceChildren(icon(on ? 'sound' : 'silent'));
}
setSound(settings.sound);
$('#sound').addEventListener('click', () => {
  setSound(!feel.sound.on);
  saveSettings({ sound: feel.sound.on });
  if (feel.sound.on) { feel.unlock(); feel.clink(0.4); }
  feel.buzz();
});

// Which way is down, as a slope across the screen, so drinks stay level when the phone leans.
function lean({ beta, gamma }) {
  if (beta === null || gamma === null) return;
  const [b, g] = [beta, gamma].map((angle) => (angle * Math.PI) / 180);
  const turned = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
  const [x, y] = [Math.cos(b) * Math.sin(g), -Math.sin(b)];
  const right = x * Math.cos(turned) - y * Math.sin(turned);
  const up = x * Math.sin(turned) + y * Math.cos(turned);
  const slope = right / Math.max(0.35, Math.abs(up));
  world.slope = Math.max(-0.85, Math.min(0.85, slope));
}
const tilt = $('#tilt');
tilt.hidden = !('DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches);
tilt.addEventListener('click', async () => {
  if (tilt.getAttribute('aria-pressed') === 'true') {
    window.removeEventListener('deviceorientation', lean);
    world.slope = 0;
    tilt.setAttribute('aria-pressed', 'false');
    return;
  }
  // iPhones ask the person first.
  const ask = DeviceOrientationEvent.requestPermission;
  const answer = ask ? await ask.call(DeviceOrientationEvent).catch(() => 'denied') : 'granted';
  if (answer !== 'granted') { toast(t('Your phone did not allow that. You can change it in the settings for this site.')); return; }
  window.addEventListener('deviceorientation', lean);
  tilt.setAttribute('aria-pressed', 'true');
  toast(t('Tilt your phone and watch the drinks'));
});

/* ---------- Language ---------- */

function speak(code) {
  setLanguage(code);
  translatePage();
  $('#language').setAttribute('aria-checked', String(language === 'ms'));
  setLight(root.dataset.light === 'night', true); // its label changes too
}
speak(settings.language || (navigator.language?.toLowerCase().startsWith('ms') ? 'ms' : 'en'));
$('#language').addEventListener('click', () => {
  speak(language === 'ms' ? 'en' : 'ms');
  saveSettings({ language });
  clearToast();
  world.ink();
  feel.tick();
  feel.buzz();
});

/* ---------- Touch ---------- */

['pointerup', 'click', 'keydown'].forEach((type) => document.addEventListener(type, feel.unlock, { passive: true, capture: true }));

let pressed = null;
const unpress = () => { pressed?.classList.remove('pressed'); pressed = null; };
document.addEventListener('pointerdown', (event) => {
  unpress();
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  pressed = button.classList.contains('dish__pour') ? button.parentElement : button;
  pressed.classList.add('pressed');
}, { passive: true });
['pointerup', 'pointercancel', 'dragend'].forEach((type) => document.addEventListener(type, unpress, { passive: true }));
document.addEventListener('scroll', unpress, { passive: true, capture: true });

/* ---------- Fitting the screen ---------- */

// Safari slides the keyboard over the page without telling the layout, so the app does.
const view = window.visualViewport;
function fit() {
  if (!view) return;
  const zoomed = view.scale > 1.02;
  // Without a field in use there is no keyboard, whatever Safari still reports.
  const typingIn = document.activeElement?.matches('input, select, textarea');
  const covered = zoomed || !typingIn ? 0 : Math.max(0, window.innerHeight - view.height - view.offsetTop);
  root.style.setProperty('--keyboard', `${covered > 60 ? Math.round(covered) : 0}px`);
  root.style.setProperty('--view-top', `${zoomed ? 0 : Math.max(0, Math.round(view.offsetTop))}px`);
  const typing = covered > 120;
  if (typing === root.classList.contains('typing')) return;
  root.classList.toggle('typing', typing);
  // Once the layout has made room for the keyboard, bring the field back into view.
  if (typing) window.setTimeout(() => { if (document.activeElement?.matches('input')) document.activeElement.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }, 120);
}
view?.addEventListener('resize', fit);
view?.addEventListener('scroll', fit);
document.addEventListener('focusin', fit);
fit();
// Safari sometimes leaves the page pushed up after the keyboard goes away.
document.addEventListener('focusout', () => window.setTimeout(() => { if (!document.activeElement?.matches('input, select')) { window.scrollTo(0, 0); fit(); } }, 80));

const trays = [...document.querySelectorAll('.tray')];
const measure = new ResizeObserver(() => {
  const tray = trays.find((one) => one.offsetHeight);
  if (tray) root.style.setProperty('--tray', `${tray.offsetHeight}px`);
});
trays.forEach((tray) => measure.observe(tray));

/* ---------- Start ---------- */

async function begin() {
  const code = location.hash.slice(1);
  if (/^[zj][\w-]{20,}$/.test(code)) {
    try {
      app.bill = await unpack(code);
      app.guest = true;
      history.replaceState({ step: 'settle' }, '', location.href);
      show('settle');
      return;
    } catch (error) {
      console.warn(error);
      window.setTimeout(() => toast(t('This link is broken or incomplete. Ask for it again.'), { seconds: 7 }), 900);
    }
  }
  // Safari may drop the page while you are in another app. Carry on where you were.
  const { step: last, bill: id } = history.state || {};
  const bill = KEPT.includes(last) && bills().find((one) => one.id === id);
  if (bill && (last === 'check' || last === 'people' || bill.people.length)) {
    app.bill = bill;
    loadPhoto(bill.id).then(async (blob) => { if (blob && app.bill === bill && !app.photo) app.photo = await openPhoto(blob).catch(() => null); });
    show(last);
    return;
  }
  history.replaceState({ step: 'home' }, '', location.pathname + location.search);
  show('home');
}

document.fonts.ready.then(() => world.ink());
begin();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
