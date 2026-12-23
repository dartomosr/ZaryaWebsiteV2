// Модуль App.jsx — операции раздела app.
import { useQuery } from '@tanstack/react-query';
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
import { sessionQuery } from '../entities/session/index.js';
import { LoginPage } from '../pages/login/index.js';
import { ProfilePage } from '../pages/profile/index.js';
import { NewsPage } from '../pages/news/index.js';
import { NotFoundPage } from '../pages/not-found/index.js';
import { PressKitPage } from '../pages/presskit/index.js';
import { PublicationPage } from '../pages/publication/index.js';
import { UpdatesPage } from '../pages/updates/index.js';
import { SiteLayout } from '../shared/ui/site-layout/index.js';
import { useScrollbarWidth } from './useScrollbarWidth.js';

// App — отображает корневой экран приложения.
// Вход: mockAuth.
// Результат: разметка React для App.
/** @param {import('react').ComponentProps<typeof LoginPage>} props */
export default function App({ mockAuth }) {
  useScrollbarWidth();
  const { data: pressKit } = usePressKit();
  const session = useQuery(sessionQuery);
  const { key, pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const previousLocation = useRef({ pathname, hash });
  const [newsScrollPositions, setNewsScrollPositions] = useState(
    /** @type {Record<string, number>} */ ({}),
  );
  const [updatePositions, setUpdatePositions] = useState(
    /** @type {Record<string, string>} */ ({}),
  );
  const newsScrollPosition =
    navigationType === 'POP' ? newsScrollPositions[key] : undefined;

  // rememberNewsScroll — сохраняет позицию прокрутки ленты.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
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

    if (
      navigationType !== 'POP' ||
      !document.activeElement?.matches('[data-update-id]')
    ) {
      document.getElementById('content')?.focus({ preventScroll: true });
    }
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
        showProfileLink={session.isSuccess && session.data.state === 'active'}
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
            element={
              <UpdatesPage
                restoreId={
                  navigationType === 'POP' ? updatePositions[key] : undefined
                }
                onOpenUpdate={(id) => {
                  setUpdatePositions((prev) => ({ ...prev, [key]: id }));
                }}
              />
            }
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
          <Route
            path="/login"
            element={<LoginPage mockAuth={mockAuth} />}
          />
          <Route
            path="/profile"
            element={
              <ProfilePage
                signOut={mockAuth?.logout}
                hint={mockAuth?.factorHint}
              />
            }
          />
          <Route
            path="*"
            element={<NotFoundPage />}
          />
        </Routes>
      </SiteLayout>
    </>
  );
}
