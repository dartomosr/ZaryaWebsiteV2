import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import './markdown-content.css';

const Markdown = lazy(() => import('react-markdown'));

/** @param {{ children: string, wideMedia?: boolean }} props */
export function MarkdownContent({ children, wideMedia = false }) {
  return (
    <div className="markdown-content">
      <Suspense fallback={<p role="status">Загрузка текста…</p>}>
        <Markdown
          skipHtml
          components={{
            h1: 'h2',
            p: ({ node, children }) => (
              <p
                className={
                  wideMedia &&
                  node?.children.length === 1 &&
                  node.children[0].type === 'element' &&
                  node.children[0].tagName === 'img'
                    ? 'markdown-content__media'
                    : undefined
                }
              >
                {children}
              </p>
            ),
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
