import { expect, test } from 'vitest';
import { entries, lookup } from '../machine/atlas.js';
import demo from '../machine/demo.json';
import {
  arrange,
  focusPanel,
  invert,
  project,
  screen,
  zoomAt,
  overview,
} from '../machine/camera.js';

// Название: каждый текст имеет один объект, все связи доступны в обе стороны.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: каждый текст имеет один объект, все связи доступны в обе стороны.
test('каждый текст имеет один объект, все связи доступны в обе стороны', () => {
  const keys = entries.map((e) => e.key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys.sort()).toEqual(demo.texts.items.map((item) => item.key).sort());
  for (const node of entries) {
    expect(node.links.length).toBeGreaterThan(0);
    for (const id of node.links) {
      expect(lookup(id).links).toContain(node.key);
    }
  }
});
// Название: при увеличении выбранная точка остаётся под указателем.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: при увеличении выбранная точка остаётся под указателем.
test('при увеличении выбранная точка остаётся под указателем', () => {
  const size = { width: 1090, height: 720 };
  const at = { x: 248, y: 392 };
  const before = invert(at, project(overview, size));
  const after = zoomAt(overview, size, 1.8, at);
  const point = screen(before, project(after, size));
  expect(point.x).toBeCloseTo(at.x);
  expect(point.y).toBeCloseTo(at.y);
  expect(zoomAt(overview, size, 0.8, at).zoom).toBe(1);
});
test.each([
  { width: 1280, height: 648 },
  { width: 390, height: 732 },
])(
  'описания помещаются в проекцию и открываются отдельно при ширине $width',
  (size) => {
    for (const space of [0, 1]) {
      /** @type {import('../machine/camera.js').Panel[]} */
      const panels = [];
      for (const node of entries.filter((n) => n.space === space)) {
        const panel = arrange(node, panels, size);
        const view = project(focusPanel(panel, size), size);
        const { x, y } = screen(panel, view);
        expect(Math.min(x, size.width - x)).toBeGreaterThan(167);
        expect(Math.min(y, size.height - y)).toBeGreaterThan(174);
        for (const other of panels) {
          const point = screen(other, view);
          expect(
            Math.abs(point.x - x) > 334 || Math.abs(point.y - y) > 348,
          ).toBe(true);
        }
        panels.push(panel);
      }
    }
  },
);
