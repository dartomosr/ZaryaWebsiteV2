import { useSyncExternalStore } from 'react';
import { StaffArea, StaffItem } from '@zarya/ui';
import { auth } from '../shared/api.js';
import { UsersPage } from '../pages/users/index.js';
import { MediaPage } from '../pages/media/index.js';
import '../styles/global.css';

/** @param {()=>void} listener */
function subscribe(listener) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}
function section() {
  const name =
    window.location.hash.slice(1) || window.location.pathname.slice(1);
  return name === 'media' ? 'media' : 'users';
}

/** @param {import('@zarya/ui').StaffProps} props */
export default function App({ mockAuth }) {
  const current = useSyncExternalStore(subscribe, section);
  const navigation = (
    <>
      <div className="group">Содержание</div>
      <StaffItem
        icon="news"
        label="Новости"
      />
      <StaffItem
        icon="updates"
        label="Обновления"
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
      {(access) =>
        current === 'media' ? (
          <MediaPage {...access} />
        ) : (
          <UsersPage {...access} />
        )
      }
    </StaffArea>
  );
}
