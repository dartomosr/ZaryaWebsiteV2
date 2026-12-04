import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import './markdown-content.css';

const Markdown = lazy(() => import('react-markdown'));

/** @param {{ children: string }} props */
export function MarkdownContent({ children }) {
  return (
    <div className="markdown-content">
      <Suspense fallback={<p role="status">Загрузка текста…</p>}>
        <Markdown
          skipHtml
          components={{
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
          }}
        >
          {children}
        </Markdown>
      </Suspense>
    </div>
  );
}
