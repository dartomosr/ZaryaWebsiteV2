import { isValidElement, lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { apiBaseUrl } from '../../config/index.js';
import { ArticlePhoto } from '../article-photo/ArticlePhoto.jsx';
import './markdown-content.css';

const Markdown = lazy(() => import('react-markdown'));

/** @param {string | undefined} src */
function resolveArticleImage(src) {
  if (src?.startsWith('/api/images/')) {
    return new URL(src, apiBaseUrl()).href;
  }
  return src;
}

/** @param {{ children: string, articlePhotos?: boolean }} props */
export function MarkdownContent({ children, articlePhotos = false }) {
  return (
    <div className="markdown-content">
      <Suspense fallback={<p role="status">Загрузка текста…</p>}>
        <Markdown
          skipHtml
          components={{
            h1: 'h2',
            ...(articlePhotos && {
              p: ({ node, children }) => {
                if (
                  node?.children.length === 1 &&
                  node.children[0].type === 'element' &&
                  node.children[0].tagName === 'img' &&
                  isValidElement(children)
                ) {
                  const { src, alt, title } =
                    /** @type {import('react').ImgHTMLAttributes<HTMLImageElement>} */ (
                      children.props
                    );
                  return (
                    <ArticlePhoto
                      key={src}
                      src={resolveArticleImage(src)}
                      alt={alt}
                      caption={title}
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
            }),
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
          }}
        >
          {children}
        </Markdown>
      </Suspense>
    </div>
  );
}
