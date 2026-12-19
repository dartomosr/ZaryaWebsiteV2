import { StaffArea, StaffItem } from '@zarya/ui';
import { auth } from '../shared/api.js';
import { UsersPage } from '../pages/users/index.js';
import '../styles/global.css';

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
    />
    <StaffItem
      icon="info"
      label="Материалы"
    />
    <div className="group">Управление</div>
    <StaffItem
      icon="users"
      label="Пользователи"
      active
    />
  </>
);

/** @param {import('@zarya/ui').StaffProps} props */
export default function App({ mockAuth }) {
  return (
    <StaffArea
      app="cms"
      auth={auth}
      mockAuth={mockAuth}
      navigation={navigation}
    >
      {(access) => <UsersPage {...access} />}
    </StaffArea>
  );
}
