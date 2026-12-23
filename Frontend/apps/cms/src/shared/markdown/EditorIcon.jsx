// Модуль EditorIcon.jsx — операции раздела markdown.
const paths = {
  bullet: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  numbered: 'M10 7h11M10 17h11M3 5l2-1v6M3 15c1-3 6-1 3 2l-3 3h4',
  link: 'M10 14l4-4M7 11l-2 2a4.25 4.25 0 0 0 6 6l2-2M11 7l2-2a4.25 4.25 0 0 1 6 6l-2 2',
  undo: 'M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo: 'M15 5l6 6-6 6m5-6H10a6 6 0 0 0-6 6v2',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  photo:
    'M3 4H21V20H3ZM3 17l5-5 4 4 4-6 5 6M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  text: 'M4 8V5h16v3M12 5v14m-4 0h8',
  chevron: 'M6 9l6 6 6-6',
  import: 'M12 15V3m-5 7 5 5 5-5M4 15v5h16v-5',
  export: 'M12 3v12M7 8l5-5 5 5M4 15v5h16v-5',
};
// EditorIcon — отображает значок команды редактора.
// Вход: name — имя элемента.
// Результат: разметка React для EditorIcon.
/** @param {{name:keyof typeof paths}} props */
export function EditorIcon({ name }) {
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
