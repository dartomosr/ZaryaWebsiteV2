import { ProfileFields } from './ProfileFields.jsx';
/** @param {{ account: import('../../../entities/session/index.js').UserProfile }} props */
export function ProfileDetails({ account }) {
  return (
    <ProfileFields
      fields={[
        ['Логин', account.username],
        ['Электронная почта', account.email],
        ['Почта подтверждена', account.emailVerified],
        ['Двухфакторная проверка', account.twoFactorEnabled],
      ]}
    />
  );
}
