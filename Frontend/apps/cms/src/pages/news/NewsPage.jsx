import { useDirectory } from '../../shared/useDirectory.js';
import { getNews } from './api/news.js';
import { NewsList } from './ui/NewsList.jsx';
import { NewsEditor } from './ui/NewsEditor.jsx';
import './news.css';
/** @typedef {{deny:()=>void,unsavedRef:import('react').RefObject<boolean>,created:(id:string)=>void}} Controls */
/** @param {Controls & {route:string}} props */
export function NewsPage({ route, ...controls }) {
  if (route === 'news') {
    return <NewsList deny={controls.deny} />;
  }
  if (route === 'news/new') {
    return <NewsEditor {...controls} />;
  }
  let id;
  try {
    id = decodeURIComponent(route.slice(5));
  } catch {
    return <p role="alert">Некорректный адрес новости.</p>;
  }
  return (
    <Existing
      id={id}
      {...controls}
    />
  );
}
/** @param {Controls & {id:string}} props */
function Existing({ id, ...controls }) {
  const { data, error, retry } = useDirectory(getNews, id, controls.deny);
  if (data) {
    return (
      <NewsEditor
        {...controls}
        initial={data}
      />
    );
  }

  function renderLoadingStatus() {
    if (error) {
      return (
        <p role="alert">
          {error}{' '}
          <button
            type="button"
            className="plain"
            onClick={retry}
          >
            Повторить
          </button>
        </p>
      );
    }

    return <p role="status">Загрузка новости…</p>;
  }

  return (
    <>
      <a href="#news">← Все новости</a>
      {renderLoadingStatus()}
    </>
  );
}
