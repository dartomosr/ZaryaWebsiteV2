// Модуль StaffIdentity.jsx — операции раздела staff.
const paths = {
  menu: 'M3 5h18 M3 12h18 M3 19h18',
  users:
    'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4q6 3.5 0 7 M18 14q4 1 4 6',
  news: 'M4 3h16v18H4z M8 8h8 M8 12h8 M8 16h4',
  updates: 'M4 8l8-5 8 5-8 5z M4 13l8 5 8-5 M4 18l8 5 8-5',
  media: 'M3 4h18v16H3z M3 16l5-6 7 8 M13 16l4-4 4 5 M16 8h.1',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 11v5 M12 7v.5',
  comments: 'M3 4h18v13H9l-5 4v-4H3z M7 9h10 M7 13h6',
  ban: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M6 6l12 12',
  back: 'M19 5L5 19 M6 5h13v13',
  logout: 'M9 4H4v16h5 M10 12h11 M16 7l5 5-5 5',
  next: 'M9 5l7 7-7 7',
  close: 'M5 5l14 14 M5 19L19 5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4 M12 15v2',
  down: 'M5 9l7 7 7-7',
  up: 'M5 15l7-7 7 7',
};
// StaffIcon — отображает значок служебного раздела.
// Вход: name — имя элемента.
// Результат: разметка React для StaffIcon.
/** @param {{name:keyof typeof paths}} props */
export function StaffIcon({ name }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
// StaffIdentity — отображает сведения о сотруднике.
// Вход: user — данные пользователя.
// Результат: разметка React для StaffIdentity.
/** @param {{user:{displayName:string,username:string}}} props */
export function StaffIdentity({ user }) {
  return (
    <span className="person">
      <span
        aria-hidden="true"
        className="avatar"
      >
        {user.displayName[0]?.toUpperCase()}
      </span>
      <span>
        <b>{user.displayName}</b>
        <small>@{user.username}</small>
      </span>
    </span>
  );
}
