// Модуль Markdown.jsx — операции раздела article.
import { isValidElement, lazy, Suspense } from 'react';
import {
  formatArticleText,
  remarkArticleTypography,
} from './article-typography.js';
import './markdown-content.css';

const Markdown = lazy(() => import('react-markdown'));

/** @typedef {import('react-markdown').Components} MarkdownComponents */
/** @typedef {import('react').ImgHTMLAttributes<HTMLImageElement>} ImageProps */

// createMarkdown — создаёт Markdown.
// Вход: Image — содержимое изображения; link — ссылку.
// Результат: результат операции createMarkdown.
/** @typedef {{src?:string,alt?:string,title?:string,standalone?:boolean}} ArticleImageProps */
/** @param {import('react').ComponentType<ArticleImageProps>} Image @param {MarkdownComponents['a']} [link] */
export function createMarkdown(Image, link) {
  const baseComponents = /** @type {MarkdownComponents} */ ({
    h1: 'h2',
    a: link,
  });
  /** @type {MarkdownComponents} */
  const articleComponents = {
    ...baseComponents,
    // p — формирует абзац статьи.
    // Вход: { node, children } — поля параметров компонента или запроса.
    // Результат: результат операции p.
    p: ({ node, children }) => {
      const first = node?.children[0];
      if (
        node?.children.length === 1 &&
        first?.type === 'element' &&
        first.tagName === 'img' &&
        isValidElement(children)
      ) {
        const { src, alt, title } = /** @type {ImageProps} */ (children.props);
        return (
          <Image
            key={src}
            src={src}
            alt={alt}
            title={title && formatArticleText(title)}
            standalone
          />
        );
      }
      return <p>{children}</p>;
    },
    // img — формирует изображение статьи.
    // Вход: { src, alt, title } — поля параметров компонента или запроса.
    // Результат: результат операции img.
    img: ({ src, alt, title }) => {
      return (
        <Image
          src={src}
          alt={alt}
          title={title}
        />
      );
    },
  };
  /** @param {{ children: string, articlePhotos?: boolean }} props */
  return function MarkdownContent({ children, articlePhotos = false }) {
    return (
      <div className="markdown-content">
        <Suspense fallback={<p role="status">Загрузка текста…</p>}>
          <Markdown
            skipHtml
            components={articlePhotos ? articleComponents : baseComponents}
            remarkPlugins={
              articlePhotos ? [remarkArticleTypography] : undefined
            }
          >
            {children}
          </Markdown>
        </Suspense>
      </div>
    );
  };
}
