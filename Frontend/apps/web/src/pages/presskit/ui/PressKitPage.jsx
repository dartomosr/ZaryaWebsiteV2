// Модуль PressKitPage.jsx — операции раздела ui.
import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { useState } from 'react';
import { usePressKit } from '../../../entities/presskit/index.js';
import {
  gameDescription,
  gameTitle,
  projectMedia,
} from '../../../shared/config/index.js';
import { MediaGallery } from '../../../shared/ui/media-gallery/MediaGallery.jsx';
import './presskit-page.css';

// PressKitPage — отображает страницу материалов для прессы.
// Вход: нет параметров.
// Результат: разметка React для PressKitPage.
export function PressKitPage() {
  usePageMetadata(
    'Материалы',
    'Арты, скриншоты и логотипы игры «ЗАРЯ: Марш Революции».',
  );
  const { flag, logo } = projectMedia;
  const { data: pressKit, isError, isFetching, refetch } = usePressKit();
  const [filter, setFilter] = useState('Все');
  const assets = [
    { ...flag, name: flag.name + ' (PNG)', category: 'Арты' },
    ...(pressKit?.images ?? []),
    {
      src: pressKit?.logoUrl ?? logo.src,
      isLogo: true,
      category: 'Логотипы',
      name: pressKit?.logoUrl ? logo.name : logo.name + ' (PNG)',
    },
  ];
  const categories = [...new Set(assets.map((item) => item.category))];
  const active = categories.includes(filter) ? filter : 'Все';
  const visible =
    active === 'Все'
      ? assets
      : assets.filter((item) => item.category === active);
  const facts = [
    { label: 'Жанр', value: pressKit?.genre },
    { label: 'Платформа', value: pressKit?.platforms.join(', ') },
    { label: 'Статус', value: pressKit?.releaseStatus },
  ].filter(({ value }) => value);
  return (
    <main
      id="content"
      className="presskit-page"
      tabIndex={-1}
    >
      <div className="container">
        <header className="presskit-page__header">
          <h1>Материалы</h1>
        </header>
        <section aria-label="Материалы для публикаций">
          {(categories.length > 2 || pressKit?.zipUrl) && (
            <div className="presskit-page__toolbar">
              {categories.length > 2 && (
                <div
                  className="presskit-page__filters"
                  role="group"
                  aria-label="Категории материалов"
                >
                  {['Все', ...categories].map((category) => {
                    return (
                      <button
                        type="button"
                        key={category}
                        aria-pressed={active === category}
                        onClick={() => {
                          setFilter(category);
                        }}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
              )}
              {pressKit?.zipUrl && (
                <a
                  className="presskit-page__archive"
                  href={pressKit.zipUrl}
                  download
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
                  </svg>
                  Скачать архив <span>ZIP</span>
                </a>
              )}
            </div>
          )}
          {isError && (
            <div className="state-message state-message--error">
              <p role="alert">Не удалось загрузить дополнительные материалы.</p>
              <button
                type="button"
                className="button button--outline"
                disabled={isFetching}
                onClick={() => {
                  void refetch();
                }}
              >
                Повторить загрузку материалов
              </button>
            </div>
          )}

          <MediaGallery items={visible} />
        </section>
        <section className="presskit-page__about">
          <div>
            <h2>{pressKit?.title ?? gameTitle}</h2>
            <p>{pressKit?.description ?? gameDescription}</p>
            {pressKit?.trailerUrl && (
              <a
                className="button button--outline"
                href={pressKit.trailerUrl}
              >
                Смотреть трейлер
              </a>
            )}
          </div>
          {facts.length > 0 && (
            <dl className="presskit-page__facts">
              {facts.map(({ label, value }) => {
                return (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                );
              })}
            </dl>
          )}
        </section>
      </div>
    </main>
  );
}
