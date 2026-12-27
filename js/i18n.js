// English and Malay. The English words are the keys, so a missing translation still reads properly.
import { MS } from './ms.js';

export let language = 'en';
export function setLanguage(code) { language = code === 'ms' ? 'ms' : 'en'; }

// Fills {name}-style gaps in one pass, so a name that contains braces is left alone.
export function t(text, values = {}) {
  const found = language === 'ms' && Object.hasOwn(MS, text) ? MS[text] : text;
  return found.replace(/\{(\w+)\}/g, (gap, key) => (Object.hasOwn(values, key) ? String(values[key]) : gap));
}

// The words written into index.html: data-t marks text, data-t-attr names attributes.
const english = new WeakMap();
const original = (element, key, now) => {
  const known = english.get(element) || {};
  english.set(element, known);
  known[key] ??= now;
  return known[key];
};

export function translatePage() {
  document.documentElement.lang = language === 'ms' ? 'ms-MY' : 'en';
  document.title = t(original(document.documentElement, 'title', document.title));
  document.querySelectorAll('[data-t]').forEach((element) => {
    element.textContent = t(original(element, 'text', element.textContent.trim()));
  });
  document.querySelectorAll('[data-t-attr]').forEach((element) => {
    element.dataset.tAttr.split(' ').forEach((name) => element.setAttribute(name, t(original(element, name, element.getAttribute(name)))));
  });
}
