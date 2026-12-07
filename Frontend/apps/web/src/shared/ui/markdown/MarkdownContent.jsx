import { isValidElement, lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { apiBaseUrl } from '../../config/index.js';
import { ArticlePhoto } from '../article-photo/index.js';
import {
  formatArticleText,
  remarkArticleTypography,
} from './article-typography.js';
import './markdown-content.css';

const Markdown = lazy(() => import('react-markdown'));

/** @typedef {import('react-markdown').Components} MarkdownComponents */
/** @typedef {import('react').ImgHTMLAttributes<HTMLImageElement>} ImageProps */

/** @param {string | undefined} src */
function resolveArticleImage(src) {
  if (src?.startsWith('/api/images/')) {
    return new URL(src, apiBaseUrl()).href;
  }
  return src;
}

/** @type {MarkdownComponents} */
const baseComponents = {
  h1: 'h2',
  a: ({ href, children, title }) => {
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
};

/** @type {MarkdownComponents} */
const articleComponents = {
  ...baseComponents,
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
        <ArticlePhoto
          key={src}
          src={resolveArticleImage(src)}
          alt={alt}
          caption={title && formatArticleText(title)}
        />
      );
    }
    return <p>{children}</p>;
  },
  img: ({ src, alt, title }) => (
    <img
      src={resolveArticleImage(src)}
      alt={alt}
      title={title}
    />
  ),
};

/** @param {{ children: string, articlePhotos?: boolean }} props */
export function MarkdownContent({ children, articlePhotos = false }) {
  return (
    <div className="markdown-content">
      <Suspense fallback={<p role="status">Загрузка текста…</p>}>
        <Markdown
          skipHtml
          components={articlePhotos ? articleComponents : baseComponents}
          remarkPlugins={articlePhotos ? [remarkArticleTypography] : undefined}
        >
          {children}
        </Markdown>
      </Suspense>
    </div>
  );
}
