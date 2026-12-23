// Модуль UpdatesPage.jsx — операции раздела ui.
import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { useUpdateFilters } from '../model/useUpdateFilters.js';
import { useUpdateView } from '../model/useUpdateView.js';
import { useUpdatesArchive } from '../model/useUpdatesArchive.js';
import { UpdateControls } from './controls/UpdateControls.jsx';
import { UpdatesTimeline } from './timeline/UpdatesTimeline.jsx';
import './updates-page.css';
import './controls/update-controls.css';
import './timeline/timeline.css';
import './timeline/version-rail.css';
// UpdatesPage — отображает страницу обновлений.
// Вход: restoreId; onOpenUpdate.
// Результат: разметка React для UpdatesPage.
/** @param {{restoreId?: string, onOpenUpdate?: (id: string) => void}} props */
export default function UpdatesPage({ restoreId, onOpenUpdate }) {
  usePageMetadata(
    'Обновления',
    'История версий и список изменений игры «ЗАРЯ: Марш Революции».',
  );
  const filters = useUpdateFilters();
  const view = useUpdateView();
  const { busy, error, loadMore, topics, visible } = useUpdatesArchive(filters);
  return (
    <main
      id="content"
      className="updates-page"
      data-detailed={view.detailed}
      tabIndex={-1}
    >
      <div className="container">
        <div className="updates-layout">
          <div className="updates-layout__intro">
            <header className="updates-page__heading">
              <h1>Обновления</h1>
              <p>Хроника разработки «ЗАРЯ: Марш Революции»</p>
            </header>
            <UpdateControls
              filters={filters}
              view={view}
            />
            {busy && (
              <p
                className="updates-status"
                role="status"
              >
                {topics.loading
                  ? 'Проверяем темы обновлений…'
                  : 'Загружаем архив…'}
              </p>
            )}
            {error && (
              <div
                className="updates-status"
                role="alert"
              >
                Не удалось загрузить весь архив.{' '}
                <button
                  type="button"
                  onClick={loadMore}
                >
                  Повторить
                </button>
              </div>
            )}
            {topics.error && (
              <div
                className="updates-status"
                role="alert"
              >
                Не удалось проверить темы некоторых обновлений.{' '}
                <button
                  type="button"
                  onClick={topics.retry}
                >
                  Повторить
                </button>
              </div>
            )}
            {!busy && !error && !topics.error && !visible.length && (
              <p
                className="updates-status"
                role="status"
              >
                {filters.filtered
                  ? 'По этим условиям ничего не найдено.'
                  : 'Опубликованных обновлений пока нет.'}
              </p>
            )}
          </div>
          {visible.length > 0 && (
            <UpdatesTimeline
              restoreId={restoreId}
              onOpenUpdate={onOpenUpdate}
              items={visible}
              detailed={view.detailed}
            />
          )}
        </div>
      </div>
    </main>
  );
}
