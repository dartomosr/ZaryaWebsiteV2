// Модуль DiscussionIcons.jsx — операции раздела ui.
// VoteIcon — отображает значок реакции.
// Вход: iconKey.
// Результат: разметка React для VoteIcon.
/** @param {{iconKey:string}} props */
export function VoteIcon({ iconKey }) {
  if (iconKey !== 'like' && iconKey !== 'dislike') {
    return null;
  }
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform={iconKey === 'dislike' ? 'rotate(180 12 12)' : undefined}>
        <path d="M7.5 10 11 6l1-4c2.4 0 3.3 1.6 3.1 3.5L14.5 9h5a2.1 2.1 0 0 1 2 2.6l-1.7 7.2a2.8 2.8 0 0 1-2.7 2.2h-6L7.5 20Z" />
        <path d="M2.5 10h5v11h-5z" />
      </g>
    </svg>
  );
}
