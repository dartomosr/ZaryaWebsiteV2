import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { StaffArea, StaffItem } from '@zarya/ui';
import { auth } from '../shared/api.js';
import { UsersPage } from '../pages/users/index.js';
import { MediaPage } from '../pages/media/index.js';
import '../styles/global.css';

const NewsPage = lazy(() => import('../pages/news/index.js'));

const UpdatesPage = lazy(() => import('../pages/updates/index.js'));
function section() {
  const name =
    window.location.hash.slice(1) || window.location.pathname.slice(1);
  if (
    name === 'updates/new' ||
    name === 'media' ||
    /^news(?:\/[^/]+)?$/.test(name)
  ) {
    return name;
  }

  return 'users';
}

/** @param {import('@zarya/ui').StaffProps} props */
export default function App({ mockAuth }) {
  const [location, setLocation] = useState(() => ({
    route: section(),
    initial: section(),
    revision: 0,
  }));
  const current = location.route;
  const unsavedRef = useRef(false);
  useEffect(() => {
    /** @param {HashChangeEvent} event */
    function navigate(event) {
      const next = section();
      if (
        next !== current &&
        unsavedRef.current &&
        !window.confirm(
          'Выйти из редактора? Несохранённые изменения будут потеряны.',
        )
      ) {
        window.history.replaceState(null, '', event.oldURL);
        return;
      }
      setLocation((previous) => {
        return {
          route: next,
          initial: next,
          revision: previous.revision + 1,
        };
      });
    }
    window.addEventListener('hashchange', navigate);
    return () => {
      window.removeEventListener('hashchange', navigate);
    };
  }, [current]);
  const navigation = (
    <>
      <div className="group">Содержание</div>
      <StaffItem
        icon="news"
        label="Новости"
        href="#news"
        active={current.startsWith('news')}
      />
      <StaffItem
        icon="updates"
        label="Обновления"
        href="#updates/new"
        active={current === 'updates/new'}
      />
      <StaffItem
        icon="media"
        label="Медиатека"
        href="#media"
        active={current === 'media'}
      />
      <StaffItem
        icon="info"
        label="Материалы"
      />
      <div className="group">Управление</div>
      <StaffItem
        icon="users"
        label="Пользователи"
        href="#users"
        active={current === 'users'}
      />
    </>
  );
  return (
    <StaffArea
      app="cms"
      requiresUserManagement={current === 'users'}
      auth={auth}
      mockAuth={mockAuth}
      navigation={navigation}
    >
      {(access) => {
        if (current.startsWith('news')) {
          return (
            <Suspense fallback={<p role="status">Загрузка редактора…</p>}>
              <NewsPage
                {...access}
                key={location.revision}
                route={location.initial}
                created={(id) => {
                  const route = 'news/' + encodeURIComponent(id);
                  window.history.replaceState(null, '', '#' + route);
                  setLocation((previous) => ({ ...previous, route }));
                }}
                unsavedRef={unsavedRef}
              />
            </Suspense>
          );
        }
        if (current === 'updates/new') {
          return (
            <Suspense fallback={<p role="status">Загрузка редактора…</p>}>
              <UpdatesPage
                deny={access.deny}
                unsavedRef={unsavedRef}
              />
            </Suspense>
          );
        }
        if (current === 'media') {
          return <MediaPage {...access} />;
        }

        return <UsersPage {...access} />;
      }}
    </StaffArea>
  );
}
