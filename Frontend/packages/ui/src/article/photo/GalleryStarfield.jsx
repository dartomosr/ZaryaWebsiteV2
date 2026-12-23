// Модуль GalleryStarfield.jsx — операции раздела photo.
// createStars — создаёт Stars.
// Вход: нет параметров.
// Результат: результат операции createStars.
function createStars() {
  let seed = 2025;

  // random — получает случайное значение.
  // Вход: нет параметров.
  // Результат: результат операции random.
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  return Array.from({ length: 120 }, (_, index) => {
    const period = 18 + random() * 24;
    return {
      id: index,
      style: /** @type {import('react').CSSProperties} */ ({
        insetInlineStart: `${random() * 100}%`,
        insetBlockStart: `${random() * 100}%`,
        '--star-size': `${0.9 + random() * 1.2}px`,
        '--star-opacity': 0.22 + random() * 0.45,
        '--star-color': index % 8 === 0 ? '#62c6d9' : '#f6e6ff',
        '--star-radius': `${12 + random() * 22}px`,
        '--star-tilt': `${random()}turn`,
        '--star-aspect': 0.45 + random() * 0.45,
        '--star-period': `${period}s`,
        '--star-delay': `-${random() * period}s`,
        '--star-direction': index % 2 === 0 ? 'normal' : 'reverse',
      }),
    };
  });
}

const stars = createStars();

// GalleryStarfield — отображает фон галереи.
// Вход: нет параметров.
// Результат: разметка React для GalleryStarfield.
export function GalleryStarfield() {
  return (
    <div
      className="article-photo-dialog__stars"
      aria-hidden="true"
    >
      {stars.map(({ id, style }) => (
        <span
          key={id}
          style={style}
        />
      ))}
    </div>
  );
}
