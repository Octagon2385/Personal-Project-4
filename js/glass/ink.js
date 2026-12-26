// Copies the paper on the page into a picture, so glass that passes over it can bend the real words.
// Shapes come from elements marked data-paper, words from elements marked data-ink.

const LONGEST = 4096; // the tallest picture every iPhone can hold

function roughEdge(context, box, teeth) {
  const width = box.width / teeth;
  const { left, top, right, bottom } = box;
  context.beginPath();
  context.moveTo(left, top);
  context.lineTo(right, top);
  context.lineTo(right, bottom - 5);
  for (let i = teeth - 1; i >= 0; i -= 1) {
    context.lineTo(left + (i + 0.5) * width, bottom);
    context.lineTo(left + i * width, bottom - 5);
  }
  context.closePath();
}

function drawWords(context, element, style, origin) {
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  context.fillStyle = style.color;
  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  const size = parseFloat(style.fontSize);
  if (element.matches('input, select')) {
    const text = element.matches('select') ? element.selectedOptions[0]?.textContent || '' : element.value || element.placeholder;
    if (!text) return;
    if (!element.value) context.globalAlpha *= 0.5;
    const box = element.getBoundingClientRect();
    const y = box.top - origin.top + box.height / 2 + size * 0.34;
    const inner = parseFloat(style.paddingLeft);
    context.save();
    context.beginPath();
    context.rect(box.left - origin.left, box.top - origin.top, box.width, box.height);
    context.clip();
    if (style.textAlign === 'right' || style.textAlign === 'end') {
      context.textAlign = 'right';
      context.fillText(text, box.right - origin.left - parseFloat(style.paddingRight), y);
    } else context.fillText(text, box.left - origin.left + inner, y);
    context.restore();
    return;
  }
  // Word by word, so wrapped lines land exactly where the page put them. Lines the page cuts off are left out.
  const lowest = element.getBoundingClientRect().bottom + 2;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const box = range.getBoundingClientRect();
      if (box.width && box.bottom < lowest) context.fillText(match[0], box.left - origin.left, box.top - origin.top + box.height / 2 + size * 0.34);
    }
  }
}

export function inkPaper(root, canvas, ratio) {
  const origin = root.getBoundingClientRect();
  if (!origin.width || !origin.height) return false;
  const scale = Math.min(ratio, LONGEST / origin.height);
  canvas.width = Math.max(1, Math.round(origin.width * scale));
  canvas.height = Math.max(1, Math.round(origin.height * scale));
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  const sheets = root.matches('[data-paper]') ? [root] : [];
  sheets.push(...root.querySelectorAll('[data-paper]'));
  sheets.forEach((sheet) => {
    const rect = sheet.getBoundingClientRect();
    const box = { left: rect.left - origin.left, top: rect.top - origin.top, right: rect.right - origin.left, bottom: rect.bottom - origin.top, width: rect.width };
    const style = getComputedStyle(sheet);
    context.fillStyle = style.getPropertyValue('--paper').trim() || '#fffefa';
    if (sheet.dataset.paper === 'torn') roughEdge(context, box, Math.round(rect.width / 10));
    else {
      context.beginPath();
      context.roundRect(box.left, box.top, rect.width, rect.height, parseFloat(style.borderTopLeftRadius) || 0);
    }
    context.fill();
  });
  root.querySelectorAll('[data-ink]').forEach((element) => {
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden') return;
    context.globalAlpha = Number(style.opacity);
    if (element.dataset.ink === 'dot') {
      const box = element.getBoundingClientRect();
      if (!box.width) return;
      context.fillStyle = style.backgroundColor;
      context.beginPath();
      context.arc(box.left - origin.left + box.width / 2, box.top - origin.top + box.height / 2, box.width / 2, 0, Math.PI * 2);
      context.fill();
    } else drawWords(context, element, style, origin);
  });
  context.globalAlpha = 1;
  return true;
}
