import { autoDetectRenderer, Container, Sprite, Texture } from 'pixi.js';
import { entries, hubs, lookup, zones } from './atlas.js';
import { drawMap } from './cartography.js';
import { generator, paintMap, illuminate } from './relief.js';
/** @typedef {CanvasRenderingContext2D} Brush */
/** @typedef {import('./atlas.js').Point} Point */

const turn = Math.PI * 2;
/** @param {Brush} g @param {Point} a @param {Point} b @param {string} color */
function circuit(g, a, b, color) {
  const mid = (a.x + b.x) / 2;
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.bezierCurveTo(mid, a.y, mid, b.y, b.x, b.y);
  g.lineWidth = 7;
  g.strokeStyle = color + '16';
  g.stroke();
  g.lineWidth = 1.6;
  g.strokeStyle = color + 'aa';
  g.stroke();
  g.fillStyle = color;
  g.fillRect(mid - 3, (a.y + b.y) / 2 - 3, 6, 6);
}
/** @param {Brush} g */
function network(g) {
  const rng = generator();
  const objects = entries.filter((item) => item.space);
  for (const item of objects) {
    for (const id of item.links) {
      const other = lookup(id);
      if (other.space && id > item.key) {
        g.setLineDash([4, 8]);
        circuit(g, item, other, '#937fbd');
        g.setLineDash([]);
      }
    }
  }
  hubs.forEach((hub, index) => {
    const { x, y, color } = hub;
    if (index) {
      circuit(g, hubs[index - 1], hub, color);
    }
    for (const item of objects.filter((node) => node.group === hub.title)) {
      circuit(g, hub, item, color);
    }
    g.save();
    g.translate(x, y);
    const halo = g.createRadialGradient(0, 0, 20, 0, 0, 183);
    halo.addColorStop(0, '#100e20');
    halo.addColorStop(0.31, color + '3f');
    halo.addColorStop(1, color + '00');
    g.fillStyle = halo;
    g.fillRect(-190, -190, 380, 380);
    for (const r of [45, 51, 68, 85, 91, 117]) {
      g.beginPath();
      g.arc(0, 0, r, 0, turn);
      g.strokeStyle = color + '68';
      g.lineWidth = 0.9;
      g.stroke();
    }
    for (let i = 0; i < 120; i++) {
      g.rotate(turn / 120);
      g.fillStyle = color + (i % 5 ? '77' : 'ea');
      g.fillRect(0, 92, 1.3, i % 5 ? 3 : 12);
    }
    for (let i = 0; i < 9; i++) {
      const r = 56 + i * 8;
      const start = rng() * turn;
      g.beginPath();
      g.arc(0, 0, r, start, start + 0.24 + rng());
      g.lineWidth = i % 3 === 0 ? 4 : 1;
      g.strokeStyle = color;
      g.stroke();
      g.fillStyle = color;
      g.fillRect(Math.cos(start) * r - 2, Math.sin(start) * r - 2, 4, 4);
    }
    for (let i = 0; i < 360; i++) {
      g.rotate(turn * rng());
      g.fillStyle = color + 'aa';
      g.fillRect(102 + rng() * 62, 0, rng() * 2, 1.4);
    }
    g.restore();
  });
}
/** @param {(g:Brush)=>void} paint @param {number} density */
function plate(paint, density) {
  const source = document.createElement('canvas');
  source.width = 1200 * density;
  source.height = 640 * density;
  const g = source.getContext('2d');
  if (!g) {
    throw new Error('Нет контекста проекции');
  }
  g.scale(density, density);
  paint(g);
  const sprite = new Sprite(Texture.from(source));
  sprite.scale.set(1 / density);
  return sprite;
}

/** @param {HTMLElement} host */
export async function createProjection(host) {
  const renderer = await autoDetectRenderer({
    preference: ['webgl', 'canvas'],
    backgroundAlpha: 0,
    autoDensity: true,
    resolution: Math.max(1, Math.min(devicePixelRatio, 2)),
    width: 1,
    height: 1,
  });
  const stage = new Container();
  const world = stage.addChild(new Container());
  const density = innerWidth < 700 ? 1.5 : 2;
  const land = world.addChild(plate(paintMap, density));
  const graph = world.addChild(plate(network, density));
  const lights = zones.map((_, i) =>
    world.addChild(plate((g) => illuminate(g, i), 1)),
  );
  const ink = document.createElement('canvas');
  const ctx = ink.getContext('2d');
  if (!ctx) {
    throw new Error('Ошибка отрисовки карты');
  }
  let previous = '';
  host.append(renderer.canvas, ink);
  return {
    /** @param {{width:number,height:number,x:number,y:number,scale:number,space:number,hover:string}} view */
    draw({ width, height, x, y, scale, space, hover }) {
      // Размер буфера в физических пикселях. Координаты сцены остаются в CSS-пикселях.
      const pixelWidth = Math.round(width * renderer.resolution);
      const pixelHeight = Math.round(height * renderer.resolution);
      if (
        renderer.canvas.width !== pixelWidth ||
        renderer.canvas.height !== pixelHeight
      ) {
        renderer.resize(width, height);
      }
      ink.hidden = space !== 0;
      const frame = [width, height, x, y, scale].join('/');
      if (!space && frame !== previous) {
        if (ink.width !== pixelWidth || ink.height !== pixelHeight) {
          ink.width = pixelWidth;
          ink.height = pixelHeight;
        }
        drawMap(ctx, { width, height, x, y, scale });
        previous = frame;
      }
      land.visible = space === 0;
      graph.visible = space === 1;
      lights.forEach((sprite, i) => {
        sprite.visible = space === 0 && hover === zones[i].key;
      });
      world.position.set(x, y);
      world.scale.set(scale);
      renderer.render(stage);
    },
    destroy() {
      ink.remove();
      stage.destroy({ children: true, texture: true, textureSource: true });
      renderer.destroy(true);
    },
  };
}
