import { createContext, useContext } from 'react';
import { ArticlePhoto, createMarkdown } from '@zarya/ui/article';
import { getPreview } from '../media/index.js';
import { mediaId } from './live.js';
import { useDirectory } from '../useDirectory.js';
export const Deny = createContext(/** @type {()=>void} */ (() => {}));

/** @param {import('@zarya/ui/article').ArticleImageProps} props */
function PreviewImage(props) {
  const id = props.src && mediaId(props.src);
  if (!id) {
    return <span>{props.alt || 'Фото недоступно'}</span>;
  }
  return (
    <ProtectedImage
      key={id}
      id={id}
      {...props}
    />
  );
}

/** @param {string} id @param {AbortSignal} signal */
export async function loadPhoto(id, signal) {
  const blob = await getPreview(id, signal);
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  signal.addEventListener(
    'abort',
    () => {
      URL.revokeObjectURL(url);
    },
    {
      once: true,
    },
  );
  return url;
}

/** @param {import('@zarya/ui/article').ArticleImageProps & {id:string}} props */
function ProtectedImage({ id, alt, title, standalone }) {
  const deny = useContext(Deny);
  const { data: url, error, retry } = useDirectory(loadPhoto, id, deny);
  if (error) {
    return (
      <button
        type="button"
        className="plain"
        onClick={retry}
      >
        Фото недоступно. Повторить
      </button>
    );
  }
  if (!url) {
    return <span role="status">Загрузка фото…</span>;
  }
  if (standalone) {
    return (
      <ArticlePhoto
        src={url}
        alt={alt}
        caption={title}
      />
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      title={title}
    />
  );
}

export const PreviewMarkdown = createMarkdown(
  PreviewImage,
  ({ children, title }) => <a title={title}>{children}</a>,
);
