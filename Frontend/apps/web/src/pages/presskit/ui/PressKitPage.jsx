import { Link } from 'react-router';
import { usePressKit } from '../../../entities/presskit/index.js';
import {
  gameDescription,
  gameTitle,
  projectMedia,
} from '../../../shared/config/index.js';
import { MediaGallery } from '../../../shared/ui/media-gallery/MediaGallery.jsx';
import './presskit-page.css';

export function PressKitPage() {
  const { flag, logo } = projectMedia;
  const { data: pressKit, isError, isFetching, refetch } = usePressKit();
  const assets = [
    {
      ...logo,
      src: pressKit?.logoUrl ?? logo.src,
      isLogo: true,
      name: pressKit?.logoUrl ? logo.name : logo.name + ' (PNG)',
    },
    ...(pressKit?.images ?? []),
    { ...flag, name: flag.name + ' (PNG)' },
  ];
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
          <div className="presskit-page__intro">
            <h1>Материалы</h1>
            <h2>{pressKit?.title ?? gameTitle}</h2>
            <p>{pressKit?.description ?? gameDescription}</p>
            <div className="presskit-page__actions">
              {pressKit?.zipUrl && (
                <a
                  className="button zarya-button"
                  href={pressKit.zipUrl}
                >
                  Скачать ZIP
                </a>
              )}
              {pressKit?.trailerUrl && (
                <a
                  className="button button--outline"
                  href={pressKit.trailerUrl}
                >
                  Смотреть трейлер
                </a>
              )}
              <a
                className="button button--outline"
                href="#presskit-assets-title"
              >
                К материалам
              </a>
            </div>
          </div>
          <div
            className="presskit-page__art"
            aria-hidden="true"
          >
            <img
              src={flag.src}
              width={flag.width}
              height={flag.height}
              alt=""
            />
          </div>
        </header>
        {facts.length > 0 && (
          <dl className="presskit-page__facts">
            {facts.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <section
          className="presskit-page__materials"
          aria-labelledby="presskit-assets-title"
        >
          <h2
            id="presskit-assets-title"
            tabIndex={-1}
          >
            Материалы для публикаций
          </h2>
          {isError && (
            <div className="state-message state-message--error">
              <p role="alert">Не удалось загрузить дополнительные материалы.</p>
              <button
                type="button"
                className="button button--outline"
                disabled={isFetching}
                onClick={() => void refetch()}
              >
                Повторить загрузку материалов
              </button>
            </div>
          )}
          <MediaGallery
            items={assets}
            download
          />
        </section>
        <div className="presskit-page__actions presskit-page__back">
          <Link
            className="button button--outline"
            to="/news"
          >
            Новости проекта
          </Link>
        </div>
      </div>
    </main>
  );
}
