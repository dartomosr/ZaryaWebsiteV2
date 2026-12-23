// Модуль HomeFaq.jsx — операции раздела ui.
import { useQuery } from '@tanstack/react-query';
import { MarkdownContent } from '../../../shared/ui/markdown/MarkdownContent.jsx';
import { getFaq } from '../api/faq.js';

// HomeFaq — отображает ответы на вопросы.
// Вход: нет параметров.
// Результат: разметка React для HomeFaq.
export default function HomeFaq() {
  const {
    data: items,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['faq'],
    // queryFn — загружает данные для кеша запроса.
    // Вход: { signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ signal }) => {
      return getFaq(signal);
    },
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    networkMode: 'always',
  });
  if (!items?.length && !isError) {
    return null;
  }

  return (
    <section
      className="container home-extra"
      aria-labelledby="faq-title"
    >
      <div className="home-extra__heading">
        <h2
          className="home-section-heading"
          id="faq-title"
        >
          Частые вопросы
        </h2>
      </div>
      {isError && (
        <div className="state-message state-message--error">
          <p role="alert">Не удалось загрузить ответы на вопросы.</p>
          <button
            type="button"
            className="button button--outline"
            disabled={isFetching}
            onClick={() => {
              void refetch();
            }}
          >
            Повторить загрузку ответов
          </button>
        </div>
      )}
      <div className="home-faq">
        {items?.map(({ id, question, answerMarkdown }, index) => {
          return (
            <details key={id}>
              <summary>
                <span aria-hidden="true">{index + 1}</span>
                {question}
              </summary>
              <div className="home-faq__answer">
                <MarkdownContent>{answerMarkdown}</MarkdownContent>
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}
