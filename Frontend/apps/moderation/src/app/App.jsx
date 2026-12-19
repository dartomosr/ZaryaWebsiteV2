import { StaffArea, StaffItem } from '@zarya/ui';
import { auth } from '../shared/api.js';
import { AccessPage } from '../pages/access/index.js';
import '../styles/global.css';

const navigation = (
  <>
    <div className="group">Модерация</div>
    <StaffItem
      icon="lock"
      label="Доступ"
      active
    />
    <StaffItem
      icon="comments"
      label="Комментарии"
    />
    <StaffItem
      icon="ban"
      label="Запреты"
    />
  </>
);
/** @param {import('@zarya/ui').StaffProps} props */
export default function App({ mockAuth }) {
  return (
    <StaffArea
      app="moderation"
      auth={auth}
      mockAuth={mockAuth}
      navigation={navigation}
    >
      {({ user }) => <AccessPage user={user} />}
    </StaffArea>
  );
}
