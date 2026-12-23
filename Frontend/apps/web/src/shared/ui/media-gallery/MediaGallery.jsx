// Модуль MediaGallery.jsx — операции раздела media-gallery.
import { ArticleGallery, ArticlePhoto } from '@zarya/ui/article';
import './media-gallery.css';

// MediaGallery — отображает галерею файлов.
// Вход: items — коллекция для отображения.
// Результат: разметка React для MediaGallery.
/** @param {{ items: { src: string, name: string, isLogo?: boolean }[] }} props */
export function MediaGallery({ items }) {
  return (
    <ArticleGallery allowDownload>
      <ul className="media-gallery">
        {items.map(({ src, name, isLogo }) => {
          return (
            <li
              key={src}
              data-logo={isLogo}
            >
              <ArticlePhoto
                src={src}
                alt={name}
              />
              <div className="media-gallery__caption">
                {name}
                <a
                  href={src}
                  download
                  aria-label={'Скачать ' + name}
                  title="Скачать оригинал"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
                  </svg>
                </a>
              </div>
            </li>
          );
        })}
      </ul>
    </ArticleGallery>
  );
}
