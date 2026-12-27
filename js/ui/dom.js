// Small helpers for building the page. Text always goes in as text, never as HTML.
import { t } from '../i18n.js';
import { DRINKS } from '../bill.js';

export const $ = (selector, root = document) => root.querySelector(selector);

export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  Object.entries(props).forEach(([name, value]) => {
    if (value === null || value === undefined || value === false) return;
    if (name === 'class') element.className = value;
    else if (name === 'style') Object.entries(value).forEach(([key, part]) => element.style.setProperty(key, part));
    else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'value') element.value = value;
    else element.setAttribute(name, value === true ? '' : value);
  });
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

const SVG = 'http://www.w3.org/2000/svg';
export function s(tag, props = {}, ...children) {
  const element = document.createElementNS(SVG, tag);
  Object.entries(props).forEach(([name, value]) => element.setAttribute(name, value));
  element.append(...children);
  return element;
}

export const icon = (name) => s('svg', { class: 'icon', 'aria-hidden': 'true' }, s('use', { href: `#i-${name}` }));

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const onDrink = (hex) => (1.05 / (light(hex) + 0.05) > (light(hex) + 0.05) / 0.06 ? '#fff' : '#17192e');

export const drinkOf = (person) => DRINKS[person.drink].colour;
export const initial = (name) => [...name.trim()][0]?.toUpperCase() || '?';

export function bead(person) {
  const colour = drinkOf(person);
  return h('span', { class: 'bead', style: { '--drink': colour, '--on-drink': onDrink(colour) }, 'aria-hidden': 'true' }, initial(person.name));
}

// A small drawn glass, for places the big drawing cannot reach.
let glasses = 0;
export function miniGlass(colour = 'var(--drink)', level = 'var(--level, 0)') {
  glasses += 1;
  const id = `in-${glasses}`;
  const shape = 'M3 2 7.6 62.5a5 5 0 0 0 5 4.5h24.8a5 5 0 0 0 5-4.5L47 2z';
  return s('svg', { class: 'seat__flat', viewBox: '0 0 50 70', 'aria-hidden': 'true' },
    s('clipPath', { id }, s('path', { d: 'M5 4 9.3 60.5a4 4 0 0 0 4 3.5h23.4a4 4 0 0 0 4-3.5L45 4z' })),
    s('path', { d: shape, fill: 'rgb(255 255 255 / 0.35)' }),
    s('g', { 'clip-path': `url(#${id})` }, s('rect', { x: 0, y: 10, width: 50, height: 62, style: `fill:${colour};translate:0 calc((1 - ${level}) * 54px);transition:translate .6s` })),
    s('path', { d: 'M12 12l2.6 40', stroke: 'rgb(255 255 255 / 0.7)', 'stroke-width': 3, 'stroke-linecap': 'round' }),
    s('path', { d: shape, fill: 'none', stroke: 'rgb(255 255 255 / 0.95)', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
}

// Tells a screen reader what just changed.
export function announce(text) {
  const box = $('#announce');
  box.textContent = '';
  window.setTimeout(() => { box.textContent = text; }, 60);
}

export function names(people) {
  const list = people.map(({ name }) => name);
  if (list.length < 2) return list[0] || '';
  return t('{names} and {last}', { names: list.slice(0, -1).join(', '), last: list[list.length - 1] });
}
