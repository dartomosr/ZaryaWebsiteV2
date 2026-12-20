import { useSyncExternalStore } from 'react';
import { StaffArea, StaffItem } from '@zarya/ui';
import { auth } from '../shared/api.js';
import { AccessPage } from '../pages/access/index.js';
import { DiscussionPage } from '../pages/discussion/index.js';
import '../styles/global.css';

/** @param {()=>void} listener */
function subscribe(listener) {
  window.addEventListener('hashchange', listener);
  return () => {
    window.removeEventListener('hashchange', listener);
  };
}
function section() {
  const name =
    window.location.hash.slice(1) || window.location.pathname.slice(1);
  if (name === 'bans' || name === 'access') {
    return name;
  }

  return 'comments';
}
/** @param {import('@zarya/ui').StaffProps & {changes?:EventTarget}} props */
export default function App({ mockAuth, changes }) {
  const current = useSyncExternalStore(subscribe, section);
  const navigation = (
    <>
      <div className="group">Обсуждения</div>
      <StaffItem
        icon="comments"
        label="Комментарии"
        href="#comments"
        active={current === 'comments'}
      />
      <StaffItem
        icon="ban"
        label="Запреты"
        href="#bans"
        active={current === 'bans'}
      />
      <div className="group">Аккаунт</div>
      <StaffItem
        icon="lock"
        label="Доступ"
        href="#access"
        active={current === 'access'}
      />
    </>
  );
  return (
    <StaffArea
      app="moderation"
      auth={auth}
      mockAuth={mockAuth}
      navigation={navigation}
    >
      {(access) => {
        if (current === 'access') {
          return <AccessPage user={access.user} />;
        }

        return (
          <DiscussionPage
            key={current}
            section={current}
            changes={changes}
            access={access}
          />
        );
      }}
    </StaffArea>
  );
}
