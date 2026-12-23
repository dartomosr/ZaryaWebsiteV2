import { generator, trace } from './relief.js';
/** @typedef {import('./atlas.js').Point} Point */
/** @typedef {number[][]} Polygon */

// Границу между соседними кварталами проводим на равном расстоянии от центров.
/** @param {Polygon} polygon @param {Point} site @param {Point} neighbor */
function split(polygon, site, neighbor) {
  const dx = neighbor.x - site.x,
    dy = neighbor.y - site.y;
  const limit = (dx * dx + dy * dy) / 2;
  /** @param {number[]} point */
  const side = ([x, y]) => dx * (x - site.x) + dy * (y - site.y) - limit;
  const result = [];
  for (const [i, p] of polygon.entries()) {
    const q = polygon[(i + 1) % polygon.length];
    const a = side(p),
      b = side(q);
    if (a < 0) {
      result.push(p);
    }
    if (a < 0 !== b < 0) {
      const t = a / (a - b);
      result.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return result;
}

/** @param {Point} center @param {number} radius */
export function cityPlan(center, radius) {
  const rng = generator(center.x);
  const streets = new Path2D(),
    avenues = new Path2D(),
    buildings = new Path2D();
  const sites = Array.from({ length: 109 }, (_, i) => {
    const a = i * 2.399 + rng() * 0.19;
    const r = Math.sqrt(i) * radius * 0.13;
    return {
      x: center.x + Math.cos(a) * r * (0.8 + rng() * 0.4),
      y: center.y + Math.sin(a) * r * 0.8,
    };
  });
  for (const [id, p] of sites.entries()) {
    const { x, y } = p;
    const r = radius * 0.21;
    let block = [
      [x - r, y - r],
      [x + r, y - r],
      [x + r, y + r],
      [x - r, y + r],
    ];
    for (const q of sites) {
      if (q === p || Math.abs(x - q.x) > 3 * r || Math.abs(y - q.y) > 3 * r) {
        continue;
      }
      block = split(block, p, q);
    }
    if (id > 55 + rng() * 38 || block.length < 3) {
      continue;
    }
    // Сетка редеет к окраинам, крупные улицы проходят сквозь кварталы.
    const density = 1 - Math.max(0, id - 21) / 90;
    const angle = Math.atan2(y - center.y, x - center.x) + rng() * 0.7;
    const local = new DOMMatrix()
      .translate(x, y)
      .rotate((angle * 180) / Math.PI);
    const step = 0.65 + rng() * 0.52;
    const cross = step * (1 + rng() * 0.75);
    for (let u = -r; u <= r; u += step) {
      let connected = false;
      for (let v = -r; v <= r; v += cross) {
        const a = local.a * u + local.c * v + x,
          b = local.b * u + local.d * v + y;
        if (
          rng() > density ||
          !block.every(([i, j], k) => {
            const next = block[(k + 1) % block.length];
            return (next[0] - i) * (b - j) > (next[1] - j) * (a - i);
          })
        ) {
          connected = false;
          continue;
        }
        if (connected) {
          streets.lineTo(a, b);
        } else {
          streets.moveTo(a, b);
        }
        connected = true;
        if (rng() < 0.72) {
          const plot = new Path2D();
          plot.rect(u + 0.1, v + 0.1, step * 0.68, cross * 0.49);
          buildings.addPath(plot, local);
        }
        streets.moveTo(a + local.a * step, b + local.b * step);
        streets.lineTo(a, b);
      }
    }
  }
  for (let i = 0; i < 13; i++) {
    const angle = (Math.PI * 2 * i) / 13 + rng() * 0.12;
    const route = [[center.x, center.y]];
    const length = radius * (0.68 + rng() * 0.55);
    for (let k = 1; k <= 8; k++) {
      const a = angle + Math.sin(k * 0.91 + i) * 0.071;
      route.push([
        center.x + (Math.cos(a) * length * k) / 8,
        center.y + (Math.sin(a) * length * k) / 10,
      ]);
    }
    avenues.addPath(trace(route));
  }
  for (const factor of [0.28, 0.63, 0.85]) {
    const ring = Array.from({ length: 20 }, (_, i) => {
      const a = (i * Math.PI) / 10;
      const r = radius * factor * (0.91 + rng() * 0.2);
      return [center.x + Math.cos(a) * r, center.y + Math.sin(a) * r * 0.81];
    });
    avenues.addPath(trace([...ring, ring[0]], true));
  }
  return { streets, avenues, buildings };
}
