import {
  LOAD_ERROR,
  NewsCard,
  useLatestNews,
} from '../../../entities/news/index.js';
import heroArt from '../assets/zarya-hero-flag.png';
import HomeSectionLink from './HomeSectionLink.jsx';
import HomeUpdates from './HomeUpdates.jsx';
import WorldMachineTerminal from './WorldMachineTerminal.jsx';
import './home-page.css';

export default function HomePage() {
  const { items, loading, error, retry } = useLatestNews();

  return (
    <main
      id="content"
      className="home-page"
      tabIndex={-1}
    >
      <div className="home-hero">
        <img
          className="home-hero__art"
          src={heroArt}
          width="1024"
          height="572"
          alt=""
          fetchPriority="high"
        />
        <div className="container">
          <h1
            className="home-hero__heading"
            aria-label="ЗАРЯ: Марш Революции"
          >
            <span className="home-hero__title">ЗАРЯ</span>
            <span className="home-hero__subtitle">Марш Революции</span>
          </h1>
          <p className="home-hero__description">
            Пошаговая сюжетная стратегия в альтернативном мире. Возьмите на себя
            роль лидера отряда и проведите его через сложные события революции
          </p>
        </div>
      </div>

      <WorldMachineTerminal />

      <div className="home-content">
        <section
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
      </div>
    </main>
  );
}
