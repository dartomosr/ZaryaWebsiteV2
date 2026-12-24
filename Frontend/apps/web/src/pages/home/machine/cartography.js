import {
  contours,
  fronts,
  shore,
  trace,
  displace,
  generator,
  territory,
} from './relief.js';
import { cityPlan } from './districts.js';
import { lookup } from './atlas.js';
import { clamp } from './camera.js';

/** @typedef {CanvasRenderingContext2D} Brush */
/** @typedef {import('./atlas.js').Point} Point */
/** @typedef {ReturnType<typeof import('./camera.js').project>} View */
const random = generator(821);
const lake = trace(
  displace(
    [
      [764, 247],
      [783, 237],
      [777, 262],
      [791, 281],
      [781, 299],
      [782, 322],
      [758, 334],
      [767, 300],
      [748, 286],
      [765, 276],
      [764, 247],
    ],
    0.24,
    0.8,
  ),
  true,
);
const streams = new Path2D();
const rivers = new Path2D();
for (const course of [
  [
    [362, 352],
    [369, 316],
    [339, 274],
    [309, 260],
    [283, 226],
    [242, 222],
    [182, 247],
  ],
  [
    [482, 145],
    [506, 196],
    [480, 238],
    [439, 257],
    [447, 285],
    [404, 303],
    [369, 316],
  ],
  [
    [550, 349],
    [578, 384],
    [557, 410],
    [563, 446],
    [584, 478],
    [565, 511],
    [583, 569],
  ],
  [
    [836, 151],
    [843, 193],
    [808, 217],
    [774, 258],
  ],
  [
    [766, 316],
    [744, 356],
    [759, 386],
    [813, 413],
  ],
  [
    [486, 388],
    [460, 419],
    [412, 430],
    [383, 415],
    [329, 421],
    [282, 400],
  ],
  [
    [903, 304],
    [946, 277],
    [977, 254],
    [1038, 269],
  ],
]) {
  const river = displace(course, 0.22, 1.4);
  rivers.addPath(trace(river));
  for (let i = 10; i < river.length - 2; i += 23) {
    const [x, y] = river[i],
      [u, v] = river[i + 2];
    const sign = random() > 0.5 ? 1 : -1;
    const angle = Math.atan2(v - y, u - x) + sign * 2.35;
    const l = 12 + random() * 42;
    streams.addPath(
      trace(
        displace(
          [
            [x, y],
            [x + Math.cos(angle) * l, y + Math.sin(angle) * l],
          ],
          0.26,
          1.2,
        ),
      ),
    );
  }
}

const roads = new Path2D(),
  secondary = new Path2D(),
  minor = new Path2D();
const streets = new Path2D(),
  blocks = new Path2D(),
  avenues = new Path2D();
/** @type {Point[]} */
const towns = [lookup('city'), lookup('aleph')];
const routes = [
  [
    [168, 200],
    [253, 208],
    [317, 199],
    [370, 232],
    [424, 244],
    [462, 289],
    [519, 281],
    [574, 251],
    [652, 248],
    [714, 229],
    [758, 211],
    [840, 242],
    [934, 215],
    [1026, 203],
  ],
  [
    [253, 208],
    [305, 146],
    [414, 158],
    [480, 110],
    [491, 178],
    [548, 215],
    [574, 251],
  ],
  [
    [216, 287],
    [286, 278],
    [370, 232],
    [392, 175],
    [491, 178],
    [519, 281],
    [563, 303],
    [610, 312],
    [658, 288],
    [714, 229],
    [740, 165],
    [831, 133],
    [889, 168],
    [934, 215],
    [959, 269],
  ],
  [
    [286, 278],
    [337, 317],
    [400, 301],
    [462, 289],
    [484, 333],
    [516, 385],
    [570, 417],
    [601, 459],
    [615, 503],
    [573, 523],
    [513, 523],
    [467, 482],
    [417, 457],
    [382, 407],
    [337, 394],
    [304, 381],
  ],
  [
    [337, 317],
    [337, 394],
    [376, 440],
    [417, 457],
    [475, 433],
    [516, 385],
    [551, 366],
    [610, 312],
    [645, 365],
    [688, 362],
    [747, 334],
    [719, 280],
    [658, 288],
  ],
  [
    [400, 301],
    [433, 338],
    [412, 383],
    [382, 407],
    [475, 433],
    [532, 454],
    [573, 523],
  ],
  [
    [610, 312],
    [592, 370],
    [618, 417],
    [601, 459],
    [664, 476],
    [615, 503],
    [638, 524],
    [664, 476],
    [651, 443],
    [618, 417],
    [645, 365],
  ],
  [
    [747, 334],
    [790, 367],
    [831, 319],
    [840, 242],
    [894, 283],
    [959, 269],
  ],
  [
    [790, 367],
    [853, 365],
    [894, 283],
    [918, 243],
    [934, 215],
  ],
  [
    [513, 523],
    [532, 454],
    [570, 417],
    [618, 417],
  ],
];
for (const line of routes) {
  roads.addPath(trace(displace(line, 0.112, 3.8)));
  for (const [x, y] of line) {
    if (!towns.some((p) => p.x === x && p.y === y)) {
      towns.push({ x, y });
    }
  }
}
/** @param {Point} a @param {Point} b */
function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
// Малые узлы подключаются к ближайшему поселению. Второй путь образует местную петлю.
for (let i = 0; i < 850; i++) {
  const node = { x: 125 + random() * 943, y: 72 + random() * 480 };
  if (!territory(node)) {
    continue;
  }
  let nearest = towns[0],
    second = towns[1];
  let nearestDistance = Infinity;
  let secondDistance = Infinity;
  for (const p of towns) {
    const d = distance(node, p);
    if (d < nearestDistance) {
      second = nearest;
      secondDistance = nearestDistance;
      nearest = p;
      nearestDistance = d;
    } else if (d < secondDistance) {
      second = p;
      secondDistance = d;
    }
  }
  if (nearestDistance < 9 || nearestDistance > 64) {
    continue;
  }
  for (const dest of [nearest, second]) {
    if (dest === second && (secondDistance > 48 || random() < 0.38)) {
      break;
    }
    const link = displace(
      [
        [node.x, node.y],
        [dest.x, dest.y],
      ],
      0.175,
      2.1,
    );
    if (link.every(([x, y]) => territory({ x, y }))) {
      secondary.addPath(trace(link));
    }
  }
  towns.push(node);
}

for (const [id, { x, y }] of towns.entries()) {
  if (id < 2) {
    const city = cityPlan({ x, y }, id === 0 ? 36 : 20);
    streets.addPath(city.streets);
    blocks.addPath(city.buildings);
    avenues.addPath(city.avenues);
    continue;
  }
  for (let i = 0; i < 4; i++) {
    const t = random() * Math.PI * 2,
      l = 4 + random() * 14;
    minor.addPath(
      trace(
        displace(
          [
            [x, y],
            [x + Math.sin(t) * l, y + Math.cos(t) * l],
          ],
          0.18,
          1.7,
        ),
      ),
    );
  }
  const local = new DOMMatrix().translate(x, y).rotate(random() * 90);
  const plan = new Path2D();
  const r = 1 + random() ** 3 * 5;
  for (let i = -r; i < r; i += 1) {
    const edge = Math.sqrt(r * r - i * i) * (0.39 + random() * 0.61);
    plan.moveTo(i, -edge);
    plan.lineTo(i, edge);
    plan.moveTo(-edge, i);
    plan.lineTo(edge, i);
  }
  streets.addPath(plan, local);
}
// Способ сглаживания зависит от реализации Canvas. Сравниваем два ряда
// точек один раз перед первым кадром, пока холст ещё пуст.
/** @param {Brush} g */
function supportsGroupedDots(g) {
  if (g.canvas.width < 128 || g.canvas.height < 8) {
    return false;
  }
  const dots = new Path2D();
  for (let i = 0; i < 16; i++) {
    const x = 4 + i * 8 + i / 16;
    g.beginPath();
    g.arc(x, 2, 0.92, 0, Math.PI * 2);
    g.fill();
    dots.moveTo(x + 0.92, 6);
    dots.arc(x, 6, 0.92, 0, Math.PI * 2);
  }
  g.fill(dots);
  const pixels = g.getImageData(0, 0, 128, 8).data;
  const half = pixels.length / 2;
  for (let i = 3; i < half; i += 4) {
    if (pixels[i] !== pixels[i + half]) {
      return false;
    }
  }
  return true;
}

/** @type {WeakMap<Brush, boolean>} */
const groupedDots = new WeakMap();
/** @param {Brush} g @param {View} view */
export function drawMap(g, { scale, x, y, width, height }) {
  const ratio = g.canvas.width / width;
  g.resetTransform();
  if (!groupedDots.has(g)) {
    groupedDots.set(g, supportsGroupedDots(g));
  }
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.setTransform(scale * ratio, 0, 0, scale * ratio, x * ratio, y * ratio);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const detail = clamp((scale - 0.6) / 1.4, 0, 1);
  /** @param {Path2D} path @param {string} color @param {number} size */
  function stroke(path, color, size) {
    g.lineWidth = size / scale;
    g.strokeStyle = color;
    g.stroke(path);
  }
  stroke(shore, '#62b0d01a', 5);
  stroke(shore, '#a4d8e29e', 1);
  g.save();
  g.clip(shore);
  if (scale > 1) {
    stroke(contours, '#c9e5e936', 0.68);
  }
  if (scale > 0.7) {
    stroke(streams, '#5aadd692', 0.52 + detail * 0.3);
  }
  if (scale > 0.75) {
    stroke(minor, '#a4bfbe44', 0.46);
    stroke(streets, '#bcdde17a', 0.23 + detail * 0.4);
    if (scale > 2) {
      g.fillStyle = '#bad6dd42';
      g.fill(blocks);
    }
    stroke(avenues, '#e1e2b9ae', 0.51 + detail * 0.59);
  }
  if (scale > 0.52) {
    stroke(secondary, '#a4b9b98a', 0.61 + detail * 0.23);
  }
  stroke(rivers, '#081822', 2.2 + detail * 2);
  stroke(rivers, '#54acd7', 0.9 + detail);
  stroke(roads, '#111a22ac', 2.2);
  stroke(roads, '#edc78bbd', clamp(scale, 0.56, 1) + detail * 0.54);
  g.fillStyle = '#ffdea2';
  const radius = clamp(scale, 0.62, 1);
  const large = (1.52 * radius) / scale;
  const small = (0.92 * radius) / scale;
  const firstSmall = 75;
  const end = scale < 0.62 ? Math.min(firstSmall, towns.length) : towns.length;
  const dots = end > firstSmall && groupedDots.get(g) ? new Path2D() : null;
  for (let id = 2; id < end; id++) {
    const p = towns[id];
    const px = x + p.x * scale,
      py = y + p.y * scale;
    if (px < 0 || py < 0 || px > width || py > height) {
      continue;
    }
    // У крупных точек общий путь меняет сглаживание краёв.
    if (id < firstSmall || !dots) {
      g.beginPath();
      g.arc(p.x, p.y, id < firstSmall ? large : small, 0, Math.PI * 2);
      g.fill();
    } else {
      dots.moveTo(p.x + small, p.y);
      dots.arc(p.x, p.y, small, 0, Math.PI * 2);
    }
  }
  if (dots) {
    g.fill(dots);
  }
  g.fillStyle = '#091928';
  g.fill(lake);
  stroke(lake, '#659fc6', 1);
  for (const line of fronts) {
    stroke(line, '#080e19af', 4);
    stroke(line, '#ffd2874a', 2.8);
    stroke(line, '#ffd28c', 1.25);
  }
  g.restore();
}
