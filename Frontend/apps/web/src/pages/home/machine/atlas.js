import demo from './demo.json';

/** @typedef {{x:number,y:number}} Point */
/** @typedef {Point & {key:string,title:string,body:string,group:string,color:string,force:string,sign:string,space:number,links:string[]}} Entry */
export const names = ['Карта Эоса', 'Сеть знаний'];
export const center = { x: 600, y: 320 };
export const amber = '#ffcb7a',
  jade = '#75d9a1',
  blue = '#86c3ff',
  rose = '#ff8d86';

/** @param {string} group @param {string} color @param {string} sign */
function place(group, color, sign) {
  /** @param {string} key @param {number} x @param {number} y @param {string} [force] @returns {Entry} */
  return (key, x, y, force = '') => {
    const item = demo.texts.items.find((t) => t.key === key);
    if (!item) {
      throw new Error('Нет описания ' + key);
    }
    return {
      key,
      x,
      y,
      force,
      color,
      group,
      sign,
      title: item.title,
      body: item.bodyMarkdown,
      space: demo.spaces.geographic.includes(key) ? 0 : 1,
      links: demo.links
        .filter((pair) => pair.includes(key))
        .flat()
        .filter((id) => id !== key),
    };
  };
}
const history = place('История', amber, 'sun');
const fist = place('Фракции', rose, 'fist');
const dawn = place('Фракции', blue, 'sun');
const mechanics = place('Механики', blue, 'gear');
const terrain = place('География', '#ffeaca', 'point');
export const zones = [
  place('Территория', jade, 'star')('north', 405, 210, 'Правительство'),
  place('Территория', rose, 'fist')('south', 518, 444, 'Чёрный Кулак'),
  place('Территория', blue, 'sun')('east', 850, 272, 'Голос Рассвета'),
];
export const entries = [
  ...zones,
  terrain('eos', 582, 307),
  terrain('city', 462, 289),
  terrain('skar', 397, 365),
  terrain('aleph', 615, 503),
  terrain('waste', 903, 163),
  history('war', 168, 190),
  history('treaty', 230, 423),
  fist('fist', 525, 112),
  dawn('dawn', 665, 494),
  mechanics('sectors', 894, 114),
  mechanics('diplomacy', 1034, 312),
  mechanics('agitation', 932, 493),
];
export const hubs = [
  { x: 344, y: 294, color: amber, title: 'История', sign: 'sun' },
  { x: 606, y: 265, color: jade, title: 'Фракции', sign: 'star' },
  { x: 822, y: 347, color: blue, title: 'Механики', sign: 'gear' },
];
/** @param {string} key */
export function lookup(key) {
  const item = entries.find((e) => e.key === key);
  if (!item) {
    throw new Error('Нет объекта ' + key);
  }
  return item;
}
