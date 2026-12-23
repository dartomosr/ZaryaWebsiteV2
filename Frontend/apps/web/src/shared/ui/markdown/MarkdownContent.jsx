// Модуль MarkdownContent.jsx — операции раздела markdown.
import { Link } from 'react-router';
import { apiBaseUrl } from '../../config/index.js';
import { ArticlePhoto, createMarkdown } from '@zarya/ui/article';
// resolveArticleImage — определяет Article изображение.
// Вход: src — Src.
// Результат: результат операции resolveArticleImage.
/** @param {string | undefined} src */
function resolveArticleImage(src) {
  if (src?.startsWith('/api/images/')) {
    return new URL(src, apiBaseUrl()).href;
  }
  return src;
}

// PublicImage — отображает общедоступное изображение.
// Вход: src — адрес файла; alt — текстовое описание; title — заголовок; standalone.
// Результат: разметка React для PublicImage.
/** @param {import('@zarya/ui/article').ArticleImageProps} props */
function PublicImage({ src, alt, title, standalone }) {
  const url = resolveArticleImage(src);
  if (standalone) {
    return (
      <ArticlePhoto
        src={url}
        alt={alt}
        caption={title}
      />
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      title={title}
    />
  );
}
export const MarkdownContent = createMarkdown(
  PublicImage,
  ({ href, children, title }) => {
    if (href?.startsWith('/') && !href.startsWith('//')) {
      return (
        <Link
          to={href}
          title={title}
        >
          {children}
        </Link>
      );
    }
    return (
      <a
        href={href}
        title={title}
      >
        {children}
      </a>
    );
  },
);
