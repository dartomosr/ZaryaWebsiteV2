import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { StatusPage } from '../../../shared/ui/status-page/StatusPage.jsx';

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
