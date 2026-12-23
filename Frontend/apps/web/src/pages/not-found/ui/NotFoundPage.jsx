// Модуль NotFoundPage.jsx — операции раздела ui.
import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { StatusPage } from '../../../shared/ui/status-page/StatusPage.jsx';

// NotFoundPage — отображает экран отсутствующей страницы.
// Вход: нет параметров.
// Результат: разметка React для NotFoundPage.
export function NotFoundPage() {
  usePageMetadata(
    'Страница не найдена',
    'Проверьте адрес или вернитесь к новостям проекта.',
  );
  return (
    <StatusPage
      title="Страница не найдена"
      message="Проверьте адрес или вернитесь к новостям проекта."
    />
  );
}
