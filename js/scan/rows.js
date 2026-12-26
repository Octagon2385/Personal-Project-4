// Groups boxes of text into the rows they were printed in.

const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

const median = (list) => (list.length ? [...list].sort((a, b) => a - b)[list.length >> 1] : 0);

// Chains boxes left to right, following each one's own slope, so tilted and curled paper still lines up.
// `flat` judges the slope of short boxes by the whole page instead of by the text around them. `lean` is
// added to every slope: bent paper can carry a price a full line away from its dish.
export function toRows(lines, { flat = false, lean = 0 } = {}) {
  const boxes = lines.map((line) => {
    const [a, b, c, d] = line.quad;
    const left = middle(a, d);
    const right = middle(b, c);
    const width = Math.max(1, right[0] - left[0]);
    return { ...line, left, right, width, slope: (right[1] - left[1]) / width, height: Math.hypot(d[0] - a[0], d[1] - a[1]) };
  });
  const wide = boxes.filter((box) => box.width > box.height * 3).map(({ slope, left, right }) => ({ slope, y: (left[1] + right[1]) / 2 }));
  const page = median(wide.map(({ slope }) => slope));
  const reach = median(boxes.map(({ height }) => height)) * 5;
  // Short boxes give a poor idea of their slope, so they borrow it from the text around them.
  const borrowed = boxes.map((box) => {
    const near = flat ? [] : wide.filter(({ y }) => Math.abs(y - (box.left[1] + box.right[1]) / 2) < reach);
    return near.length > 2 ? median(near.map(({ slope }) => slope)) : page;
  });
  boxes.forEach((box, i) => {
    if (box.width < box.height * 4 || Math.abs(box.slope - borrowed[i]) > 0.12) box.slope = borrowed[i];
    box.slope += lean;
  });
  const tilt = page + lean;
  boxes.sort((a, b) => a.left[0] - b.left[0]);

  const rows = [];
  for (const box of boxes) {
    let best = null;
    let bestGap = Infinity;
    for (const row of rows) {
      const end = row[row.length - 1];
      const across = box.left[0] - end.right[0];
      const least = Math.min(end.height, box.height);
      if (across < -least * 1.2) continue;
      const gap = Math.abs(box.left[1] - (end.right[1] + ((end.slope + box.slope) / 2) * across));
      if (gap < least * 0.55 && gap < bestGap) { best = row; bestGap = gap; }
    }
    if (best) best.push(box);
    else rows.push([box]);
  }

  // Sort by where each row would cross the middle of the page.
  const centreOf = (box) => (box.left[0] + box.right[0]) / 2;
  const centre = boxes.reduce((sum, box) => sum + centreOf(box), 0) / Math.max(1, boxes.length);
  const level = (row) => row.reduce((sum, box) => sum + (box.left[1] + box.right[1]) / 2 + tilt * (centre - centreOf(box)), 0) / row.length;
  return rows.map((row) => ({ boxes: row, y: level(row) })).sort((a, b) => a.y - b.y);
}
