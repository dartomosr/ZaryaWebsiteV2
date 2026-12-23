import { center } from './atlas.js';
/** @typedef {import('./atlas.js').Point} Point */
/** @typedef {{width:number,height:number}} Size */
/** @typedef {Point & {zoom:number}} Camera */
/** @typedef {Point & {key:string,side:number}} Panel */
export const overview = { ...center, zoom: 1 };
/** @param {number} n @param {number} min @param {number} max */
export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}
/** @param {Size} size */
export function fit({ width, height }) {
  return Math.min(width / 1200, height / 640);
}
/** @param {Camera} camera @param {Size} size */
export function project(camera, size) {
  const scale = fit(size) * camera.zoom;
  return {
    ...size,
    scale,
    x: size.width / 2 - camera.x * scale,
    y: size.height / 2 - camera.y * scale,
  };
}
/** @param {Point} p @param {ReturnType<typeof project>} view */
export function screen(p, view) {
  return { x: p.x * view.scale + view.x, y: p.y * view.scale + view.y };
}
/** @param {Point} p @param {ReturnType<typeof project>} view */
export function invert(p, view) {
  return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
}
/** @param {Camera} camera */
export function constrain(camera) {
  return {
    ...camera,
    x: clamp(camera.x, -160, 1360),
    y: clamp(camera.y, -270, 910),
  };
}
/** @param {Camera} camera @param {Size} size @param {number} factor @param {Point} at @param {Point} [to] */
export function zoomAt(camera, size, factor, at, to = at) {
  const target = invert(at, project(camera, size));
  const zoom = clamp(camera.zoom * factor, 1, Math.max(5, 3 / fit(size)));
  const scale = fit(size) * zoom;
  return constrain({
    zoom,
    x: target.x - (to.x - size.width / 2) / scale,
    y: target.y - (to.y - size.height / 2) / scale,
  });
}
/** @param {Size} size */
export function readingZoom(size) {
  return Math.max(1.85, 1.35 / fit(size));
}
/** @param {import('./atlas.js').Entry} node @param {Panel[]} panels @param {Size} size */
export function arrange(node, panels, size) {
  const zoom = readingZoom(size);
  const scale = zoom * fit(size);
  const width = Math.min(size.width - 32, 334);
  const gap = (width / 2 + 74) / scale;
  const portrait = size.width < 580 && size.height > 480;
  const direction = node.x > 600 ? -1 : 1;
  // Места остаются в координатах проекции даже после перемещения камеры.
  for (let row = 0; row <= panels.length; row++) {
    for (const side of [direction, -direction]) {
      for (const sign of [1, -1]) {
        const x = node.x + (portrait ? 0 : gap * side);
        const y =
          node.y + ((portrait ? side * 245 : 0) + sign * row * 370) / scale;
        if (
          panels.some(
            (p) =>
              Math.abs(p.x - x) * scale < width + 20 &&
              Math.abs(p.y - y) * scale < 360,
          )
        ) {
          continue;
        }
        return { key: node.key, x, y, side };
      }
    }
  }
  throw new Error('Нет места для описания');
}
/** @param {Panel} panel @param {Size} size */
export function focusPanel(panel, size) {
  const zoom = readingZoom(size);
  const portrait = size.width < 580 && size.height > 480;
  const offset = clamp((size.width - 384) / 2, 0, 145);
  return {
    x: panel.x - (portrait ? 0 : (panel.side * offset) / (fit(size) * zoom)),
    y:
      panel.y -
      (portrait
        ? (panel.side * clamp((size.height - 455) / 2, 0, 65)) /
          (fit(size) * zoom)
        : 0),
    zoom,
  };
}
