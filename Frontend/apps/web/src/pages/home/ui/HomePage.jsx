import { Link } from 'react-router';
import {
  LOAD_ERROR,
  NewsCard,
  useLatestNews,
} from '../../../entities/news/index.js';
import {
  gameDescription,
  gameTitle,
  projectMedia,
} from '../../../shared/config/index.js';
import HomeFaq from './HomeFaq.jsx';
import HomeSectionLink from './HomeSectionLink.jsx';
import HomeUpdates from './HomeUpdates.jsx';
import WorldMachineTerminal from './WorldMachineTerminal.jsx';
import './home-page.css';

export default function HomePage() {
  const { items, loading, error, retry } = useLatestNews();
  const { flag } = projectMedia;

  return (
    <main
      id="content"
      className="home-page"
      tabIndex={-1}
    >
      <div className="home-hero">
        <img
          className="home-hero__art"
          src={flag.src}
          width={flag.width}
          height={flag.height}
          alt=""
          fetchPriority="high"
        />
        <div className="container">
          <h1
            className="home-hero__heading"
            aria-label={gameTitle}
          >
            <span className="home-hero__title">ЗАРЯ</span>
            <span className="home-hero__subtitle">Марш Революции</span>
          </h1>
          <p className="home-hero__description">{gameDescription}</p>
        </div>
      </div>

      <WorldMachineTerminal />

      <div className="home-content">
        <section
          id="news"
          tabIndex={-1}
          className="container home-news"
          aria-labelledby="latest-title"
          aria-busy={loading}
        >
          <h2
            className="home-section-heading"
            id="latest-title"
          >
            Новости
          </h2>
          <div className="news-grid">
            {items.map((item) => (
              <NewsCard
                key={item.id}
                item={item}
                dateAtBottom
              />
            ))}
          </div>
          {loading && (
            <p
              className="state-message"
              role="status"
            >
              Загрузка новостей…
            </p>
          )}
          {!loading && !error && items.length === 0 && (
            <p className="state-message">Опубликованных новостей пока нет.</p>
          )}
          {error && (
            <div className="state-message state-message--error">
              <p role="alert">{LOAD_ERROR}</p>
              <button
                className="button button--outline"
                onClick={retry}
              >
                Повторить попытку
              </button>
            </div>
          )}
          <HomeSectionLink to="/news">Все новости</HomeSectionLink>
        </section>

        <HomeUpdates />
        <HomeFaq />
        <section
          className="container home-extra home-presskit"
          aria-labelledby="presskit-title"
        >
          <div className="home-presskit__panel">
            <div>
              <h2
                className="home-section-heading"
                id="presskit-title"
              >
                Материалы
              </h2>
              <p>
                Описание игры, логотип и иллюстрации для публикаций о проекте.
              </p>
            </div>
            <Link
              className="button zarya-button"
              to="/materials"
            >
              Открыть материалы
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
