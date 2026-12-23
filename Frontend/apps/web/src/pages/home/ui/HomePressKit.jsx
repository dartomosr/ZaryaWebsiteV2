// Модуль HomePressKit.jsx — операции раздела ui.
import { useState } from 'react';
import { usePressKit } from '../../../entities/presskit/index.js';
import { projectMedia } from '../../../shared/config/index.js';
import { StarAction } from '../../../shared/ui/star-action/index.js';

// HomePressKit — отображает материалы для прессы.
// Вход: нет параметров.
// Результат: разметка React для HomePressKit.
export default function HomePressKit() {
  const { data } = usePressKit();
  const [selected, setSelected] = useState('');
  const [failed, setFailed] = useState(/** @type {string[]} */ ([]));
  const { flag, logo } = projectMedia;
  const images = data?.images ?? [];
  const groups = [
    {
      label: 'Арты',
      icon: 'M3 21l2-6L18 2l4 4L9 19zM15 5l4 4M5 15l4 4',
      items: [...images.filter((image) => image.category === 'Концепты'), flag],
    },
    {
      label: 'Скриншоты',
      icon: 'M2 4h20v16H2zM2 18l6-5 3 3 5-6 6 6M10 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
      items: images.filter((image) => image.category === 'Скриншоты'),
    },
    {
      label: 'Логотипы',
      icon: 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
      isLogo: true,
      items: [{ ...logo, src: data?.logoUrl ?? logo.src }],
    },
  ];
  const previews = groups.flatMap(({ items, ...group }) => {
    const available = items.filter(({ src }) => !failed.includes(src));
    if (!available.length && group.isLogo && !failed.includes(logo.src)) {
      available.push(logo);
    }
    if (available.length) {
      return [{ ...group, image: available[0], count: available.length }];
    }

    return [];
  });
  const active =
    previews.find(({ label }) => label === selected) ?? previews[0];

  // previewProps — собирает параметры предпросмотра.
  // Вход: label — Label.
  // Результат: объект с полями onMouseEnter, onFocus, onClick.
  /** @param {string} label */
  function previewProps(label) {
    // show — открывает выбранный элемент.
    // Вход: нет параметров.
    // Результат: без возвращаемого значения.
    const show = () => {
      setSelected(label);
    };
    return {
      'aria-pressed': active?.label === label,
      onMouseEnter: show,
      onFocus: show,
      onClick: show,
    };
  }

  return (
    <section
      className="container home-extra home-presskit"
      aria-labelledby="presskit-title"
    >
      <h2
        className="home-section-heading"
        id="presskit-title"
      >
        Материалы
      </h2>
      <div className="home-presskit__body">
        <div className="home-presskit__catalog">
          {previews.map(({ label, icon, count }) => {
            return (
              <button
                type="button"
                key={label}
                {...previewProps(label)}
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d={icon} />
                </svg>
                {label} <span>{count}</span>
              </button>
            );
          })}
          <StarAction to="/materials">Открыть материалы</StarAction>
        </div>
        {previews.length > 0 && (
          <div
            className="home-presskit__fan"
            role="group"
            aria-label="Предпросмотр материалов"
          >
            {previews.map(({ label, image, isLogo }) => {
              return (
                <button
                  type="button"
                  key={label}
                  {...previewProps(label)}
                >
                  <img
                    key={image.src}
                    src={image.src}
                    alt={image.name}
                    data-logo={isLogo}
                    loading="lazy"
                    onError={() => {
                      setFailed((urls) => [...urls, image.src]);
                    }}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
