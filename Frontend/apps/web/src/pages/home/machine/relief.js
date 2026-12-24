import { zones } from './atlas.js';
/** @typedef {CanvasRenderingContext2D} Brush */
/** @typedef {number[][]} Line */

export function generator(seed = 8731) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** @param {Line} points @param {number} roughness @param {number} [limit] */
export function displace(points, roughness, limit = 1) {
  const rng = generator(
    107 + Math.round(points[0][0] * 31 + points[0][1] * 11),
  );
  /** @type {Line} */
  const result = [];
  /** @param {number[]} a @param {number[]} b @param {number} depth */
  function divide(a, b, depth) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    if (!depth || Math.hypot(dx, dy) < limit) {
      result.push(a);
      return;
    }
    const t = 0.39 + rng() * 0.22;
    const offset = (rng() * 2 - 1) * roughness;
    const m = [a[0] + dx * t + dy * offset, a[1] + dy * t - dx * offset];
    divide(a, m, depth - 1);
    divide(m, b, depth - 1);
  }
  for (let i = 1; i < points.length; i++) {
    divide(points[i - 1], points[i], 8);
  }
  result.push(points[points.length - 1]);
  return result;
}
/** @param {Line} line @param {boolean} [close] */
export function trace(line, close = false) {
  const p = new Path2D();
  p.moveTo(line[0][0], line[0][1]);
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i],
      [nx, ny] = line[i + 1];
    p.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  const last = line[line.length - 1];
  p.lineTo(last[0], last[1]);
  if (close) {
    p.closePath();
  }
  return p;
}

// Участки берега и границ общие для заливки, обводки и проверки попадания.
const west = displace(
  [
    [274, 356],
    [243, 335],
    [226, 303],
    [201, 310],
    [165, 281],
    [149, 282],
    [120, 254],
    [147, 250],
    [171, 235],
    [212, 232],
    [182, 219],
    [153, 220],
    [121, 204],
    [144, 195],
    [177, 169],
    [214, 168],
    [243, 187],
    [266, 156],
    [268, 126],
    [284, 138],
    [309, 122],
    [339, 136],
    [351, 107],
    [378, 82],
    [401, 92],
    [397, 115],
    [425, 132],
    [452, 116],
    [440, 96],
    [465, 74],
    [495, 55],
    [507, 72],
    [554, 48],
    [544, 74],
    [597, 77],
    [610, 94],
    [576, 106],
    [553, 129],
    [580, 143],
    [618, 132],
    [647, 151],
    [678, 117],
  ],
  0.265,
  0.72,
);
const east = displace(
  [
    [678, 117],
    [696, 95],
    [720, 96],
    [762, 74],
    [751, 108],
    [732, 134],
    [760, 158],
    [798, 147],
    [816, 119],
    [850, 136],
    [882, 112],
    [903, 86],
    [955, 66],
    [974, 85],
    [938, 95],
    [980, 119],
    [984, 159],
    [1028, 175],
    [1067, 169],
    [1110, 184],
    [1080, 198],
    [1038, 203],
    [1014, 217],
    [1031, 233],
    [1098, 244],
    [1075, 269],
    [1010, 262],
    [985, 285],
    [978, 324],
    [958, 337],
    [948, 322],
    [932, 301],
    [916, 338],
    [896, 357],
    [881, 392],
    [843, 379],
    [812, 405],
    [795, 401],
    [773, 449],
    [749, 453],
  ],
  0.26,
  0.72,
);
const south = displace(
  [
    [749, 453],
    [712, 435],
    [685, 444],
    [713, 480],
    [695, 512],
    [716, 539],
    [684, 548],
    [653, 538],
    [623, 555],
    [601, 541],
    [557, 563],
    [530, 592],
    [510, 578],
    [510, 553],
    [489, 535],
    [451, 547],
    [427, 529],
    [457, 511],
    [434, 480],
    [407, 485],
    [387, 511],
    [349, 495],
    [353, 474],
    [335, 458],
    [319, 456],
    [299, 415],
    [252, 407],
    [229, 385],
    [252, 372],
    [274, 356],
  ],
  0.265,
  0.72,
);
const split = displace(
  [
    [678, 117],
    [670, 147],
    [640, 173],
    [652, 208],
    [684, 214],
    [701, 250],
    [674, 277],
    [671, 314],
    [623, 354],
  ],
  0.185,
);
const ridge = displace(
  [
    [274, 356],
    [322, 349],
    [350, 327],
    [398, 339],
    [444, 367],
    [480, 362],
    [500, 341],
    [555, 329],
    [587, 354],
    [623, 354],
  ],
  0.177,
);
const fault = displace(
  [
    [623, 354],
    [646, 387],
    [689, 395],
    [723, 421],
    [749, 453],
  ],
  0.19,
);
const areas = [
  trace([...west, ...split, ...[...ridge].reverse()], true),
  trace([...south, ...ridge, ...fault], true),
  trace([...east, ...[...fault].reverse(), ...[...split].reverse()], true),
];
export const fronts = [split, ridge, fault].map((line) => trace(line));
export const shore = trace([...west, ...east, ...south], true);
const rng = generator(791);
for (const [x, y, rx, ry, angle, index] of [
  [122, 315, 30, 6, 0.86, 0],
  [161, 338, 11, 6, 0.4, 0],
  [203, 132, 34, 8, -0.4, 0],
  [243, 108, 11, 4, -0.64, 0],
  [324, 67, 13, 6, -0.6, 0],
  [632, 70, 21, 6, -0.9, 0],
  [661, 57, 9, 3, -0.74, 0],
  [282, 460, 18, 6, 0.63, 1],
  [336, 520, 8, 7, 0.2, 1],
  [416, 560, 26, 6, -0.3, 1],
  [757, 535, 9, 4, 0.3, 1],
  [906, 422, 51, 13, -0.81, 2],
  [944, 409, 15, 6, -0.98, 2],
  [979, 371, 22, 6, -0.63, 2],
  [1036, 323, 25, 7, -0.97, 2],
  [1062, 136, 18, 11, 0.3, 2],
  [1011, 104, 27, 6, 0.65, 2],
  [790, 92, 16, 5, -0.88, 2],
]) {
  for (let i = 0; i < 15; i++) {
    const a = i ? (rng() - 0.5) * rx * 3 : 0,
      b = i ? (rng() - 0.5) * ry * 3.8 : 0;
    const s = i ? 0.035 + rng() * 0.12 : 1;
    const outline = Array.from({ length: 18 }, (_, j) => {
      const t = (Math.PI * j) / 9;
      const u = a + Math.cos(t) * rx * s * (0.68 + rng() * 0.56),
        v = b + Math.sin(t) * ry * s * (0.52 + rng() * 0.88);
      return [
        x + u * Math.cos(angle) - v * Math.sin(angle),
        y + u * Math.sin(angle) + v * Math.cos(angle),
      ];
    });
    const island = trace(displace([...outline, outline[0]], 0.28, 0.65), true);
    areas[index].addPath(island);
    shore.addPath(island);
  }
}
// Маска даёт быстрый поиск по координатам при построении сети дорог.
function makeIndex() {
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 1280;
  const brush = canvas.getContext('2d');
  if (!brush) {
    throw new Error('Не удалось создать маску карты');
  }
  brush.scale(2, 2);
  areas.forEach((path, index) => {
    brush.fillStyle = 'rgb(' + (index + 1) * 70 + ',0,0)';
    brush.fill(path);
  });
  const pixels = brush.getImageData(0, 0, canvas.width, canvas.height).data;
  const indices = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = Math.round(pixels[i * 4] / 70);
  }
  return indices;
}
const indexMap = makeIndex();
/** @param {import('./atlas.js').Point} point */
export function territory({ x, y }) {
  if (x < 0 || y < 0 || x >= 1200 || y >= 640) {
    return undefined;
  }
  const offset = Math.floor(y * 2) * 2400 + Math.floor(x * 2);
  return zones[indexMap[offset] - 1];
}
/** @param {Brush} ctx @param {number} index */
export function illuminate(ctx, index) {
  ctx.fillStyle = zones[index].color + '19';
  ctx.fill(areas[index]);
}

/** @param {Brush} ctx */
export function paintMap(ctx) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.shadowBlur = 34;
  ctx.shadowColor = '#258cd3b0';
  ctx.fillStyle = '#15394b';
  ctx.fill(shore);
  ctx.shadowBlur = 0;
  const colors = ['#112f36', '#30202b', '#102941'];
  areas.forEach((shape, i) => {
    ctx.fillStyle = colors[i];
    ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    ctx.lineWidth = 2;
    ctx.shadowBlur = 22;
    ctx.shadowColor = zones[i].color;
    ctx.strokeStyle = zones[i].color + '66';
    ctx.stroke(shape);
    ctx.restore();
  });
  ctx.clip(shore);
  shade(ctx);
  ctx.restore();
}

// Поле высот строится вдоль осей хребтов. Наклон задаёт яркость склонов.
const ranges = [
  [
    [188, 186],
    [246, 192],
    [330, 168],
    [416, 159],
    [472, 114],
    [554, 85],
  ],
  [
    [264, 390],
    [325, 354],
    [374, 345],
    [422, 375],
    [474, 393],
    [539, 348],
    [601, 360],
    [664, 411],
  ],
  [
    [716, 218],
    [766, 174],
    [833, 166],
    [900, 132],
    [957, 82],
  ],
  [
    [823, 373],
    [866, 340],
    [918, 307],
    [956, 257],
    [1012, 247],
  ],
  [
    [345, 455],
    [426, 454],
    [469, 486],
    [526, 493],
    [545, 534],
  ],
  [
    [504, 184],
    [548, 194],
    [603, 178],
  ],
  [
    [712, 360],
    [765, 367],
    [805, 350],
  ],
  [
    [263, 239],
    [284, 282],
    [334, 305],
  ],
];
// Рельеф и изолинии одинаковы при каждом открытии терминала в этой вкладке.
/** @type {HTMLCanvasElement | undefined} */
let terrainCache;
/** @param {Brush} ctx */
function shade(ctx) {
  terrainCache ??= buildTerrain();
  if (terrainCache) {
    ctx.drawImage(terrainCache, 0, 0, 1200, 640);
  }
}

function buildTerrain() {
  const width = 1800,
    height = 960;
  const terrain = document.createElement('canvas');
  terrain.width = width;
  terrain.height = height;
  const brush = terrain.getContext('2d');
  if (!brush) {
    return;
  }
  const pixels = brush.createImageData(width, height);
  const heightMap = new Float32Array(width * height);
  const random = generator();
  const field = Float32Array.from({ length: 65536 }, () => random() - 0.5);
  /** @param {number} x @param {number} y */
  function noise(x, y) {
    const u = Math.floor(x),
      v = Math.floor(y);
    const a = x - u,
      b = y - v;
    const k = (u + v * 256) & 65535;
    return (
      (field[k] * (1 - a) + field[(k + 1) & 65535] * a) * (1 - b) +
      (field[(k + 256) & 65535] * (1 - a) + field[(k + 257) & 65535] * a) * b
    );
  }
  for (const [index, range] of ranges.entries()) {
    const radius = index < 3 ? 48 : 32;
    for (const [cx, cy] of displace(range, 0.18, 4)) {
      for (
        let y = Math.max(0, Math.floor(cy * 1.5 - radius));
        y < Math.min(height, cy * 1.5 + radius);
        y++
      ) {
        for (
          let x = Math.max(0, Math.floor(cx * 1.5 - radius));
          x < Math.min(width, cx * 1.5 + radius);
          x++
        ) {
          const d =
            ((cx * 1.5 - x) ** 2 + (cy * 1.5 - y) ** 2) / (radius * radius);
          if (d < 1) {
            heightMap[y * width + x] = Math.max(
              heightMap[y * width + x],
              (1 - d) ** 2,
            );
          }
        }
      }
    }
  }
  for (let y = 1; y < height; y++) {
    for (let x = 1; x < width; x++) {
      const k = y * width + x;
      const a = noise(x / 46, y / 46),
        b = noise(x / 18, y / 18),
        c = noise(x / 7, y / 7);
      const detail = noise(x / 3, y / 3);
      const h =
        heightMap[k] *
          (0.8 - Math.abs(a + b * 0.56 + c * 0.26 + detail * 0.12)) +
        a * 0.22 +
        b * 0.11 +
        c * 0.05;
      heightMap[k] = h;
      const slope = (h - heightMap[k - width] + h - heightMap[k - 1]) * 2.4;
      const light = slope + h * 0.34 + random() * 0.045;
      const p = k * 4;
      pixels.data[p] = light > 0 ? 175 : 1;
      pixels.data[p + 1] = light > 0 ? 207 : 8;
      pixels.data[p + 2] = light > 0 ? 214 : 17;
      pixels.data[p + 3] = Math.min(140, Math.abs(light) * 214);
    }
  }
  contours = isolines(heightMap, width, height);
  brush.putImageData(pixels, 0, 0);
  return terrain;
}

export let contours = new Path2D();
// Пересечения горизонталей с рёбрами треугольников поля высот.
/** @param {Float32Array} data @param {number} width @param {number} height */
function isolines(data, width, height) {
  const path = new Path2D();
  const step = 5;
  /** @param {number} x @param {number} y @param {number} a @param {number} b @param {number} c @param {number} size */
  function triangle(x, y, a, b, c, size) {
    const max = Math.max(a, b, c);
    if (max < 0.16) {
      return;
    }
    for (let level = 0.16; level < max; level += 0.14) {
      const ab = a > level !== b > level;
      const ac = a > level !== c > level;
      if (!ab && !ac) {
        continue;
      }
      if (ab) {
        path.moveTo(x + (size * (level - a)) / (b - a), y);
      } else {
        path.moveTo(x, y + (size * (level - a)) / (c - a));
      }
      if (ab && ac) {
        path.lineTo(x, y + (size * (level - a)) / (c - a));
      } else {
        const t = (level - b) / (c - b);
        path.lineTo(x + size * (1 - t), y + size * t);
      }
    }
  }
  for (let y = 0; y < height - step; y += step) {
    for (let x = 0; x < width - step; x += step) {
      const k = y * width + x;
      const b = data[k + step],
        c = data[k + width * step];
      triangle(x / 1.5, y / 1.5, data[k], b, c, step / 1.5);
      triangle(
        (x + step) / 1.5,
        (y + step) / 1.5,
        data[k + step + width * step],
        c,
        b,
        -step / 1.5,
      );
    }
  }
  return path;
}
