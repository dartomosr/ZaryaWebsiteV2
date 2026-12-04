import { useEffect, useRef, useState } from 'react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router';
import { usePressKit } from '../entities/presskit/index.js';
import { HomePage } from '../pages/home/index.js';
import { NewsPage } from '../pages/news/index.js';
import { NotFoundPage } from '../pages/not-found/index.js';
import { PressKitPage } from '../pages/presskit/index.js';
import { PublicationPage } from '../pages/publication/index.js';
import { SectionPlaceholderPage } from '../pages/section-placeholder/index.js';
import { UpdatesPage } from '../pages/updates/index.js';
import { placeholderSections } from '../shared/config/index.js';
import { SiteLayout } from '../shared/ui/site-layout/index.js';

export default function App() {
  const pressKit = usePressKit();
  const { key, pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const previousLocation = useRef({ pathname, hash });
  const [newsScrollPositions, setNewsScrollPositions] = useState(
    /** @type {Record<string, number>} */ ({}),
  );
  const newsScrollPosition =
    navigationType === 'POP' ? newsScrollPositions[key] : undefined;

  function rememberNewsScroll() {
    const scrollY = window.scrollY;
    setNewsScrollPositions((positions) => ({
      ...positions,
      [key]: scrollY,
    }));
  }

  useEffect(() => {
    const changedPath = previousLocation.current.pathname !== pathname;
    const clearedHash = Boolean(previousLocation.current.hash && !hash);
    previousLocation.current = { pathname, hash };
    const anchor = hash && document.getElementById(hash.slice(1));
    if (anchor) {
      anchor.focus({ preventScroll: true });
      anchor.scrollIntoView();
      return;
    }
    if (!changedPath && !clearedHash) {
      return;
    }

    document.getElementById('content')?.focus({ preventScroll: true });
    if (navigationType !== 'POP') {
      window.scrollTo(0, 0);
    }
  }, [hash, navigationType, pathname]);

  return (
    <>
      {import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCKS === 'true' && (
        <p className="mock-notice">Тестовые данные</p>
      )}
      <SiteLayout
        pressEmail={pressKit?.pressEmail}
        socialUrls={pressKit?.socialUrls}
      >
        <Routes>
          <Route
            path="/"
            element={<HomePage />}
          />
          <Route
            path="/news"
            element={
              <NewsPage
                key={key}
                scrollPosition={newsScrollPosition}
                onOpenNews={rememberNewsScroll}
              />
            }
          />
          <Route
            path="/news/:id"
            element={<PublicationPage collection="news" />}
          />
          <Route
            path="/updates"
            element={<UpdatesPage />}
          />
          <Route
            path="/updates/:id"
            element={<PublicationPage collection="updates" />}
          />
          <Route
            path="/materials"
            element={<PressKitPage />}
          />
          <Route
            path="/presskit"
            element={
              <Navigate
                to="/materials"
                replace
              />
            }
          />
          {placeholderSections.map(({ path, title, message }) => (
            <Route
              key={path}
              path={path}
              element={
                <SectionPlaceholderPage
                  title={title}
                  message={message}
                />
              }
            />
          ))}
          <Route
            path="*"
            element={<NotFoundPage />}
          />
        </Routes>
      </SiteLayout>
    </>
  );
}
