import { useEffect, useRef, useState } from 'react';
import { useDirectory } from '../../useDirectory.js';
import { getPreview } from '../api/media.js';

/** @param {{blob:Blob,alt:string,onLoad?:()=>void,onError?:()=>void}} props */
export function BlobImage({ blob, alt, onLoad, onError }) {
  const image = useRef(/** @type {HTMLImageElement|null} */ (null));
  useEffect(() => {
    const node = image.current;
    if (!node) {
      return;
    }
    const url = URL.createObjectURL(blob);
    node.src = url;
    return () => {
      node.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  return (
    <img
      ref={image}
      alt={alt}
      onLoad={onLoad}
      onError={onError}
    />
  );
}

/** @param {{id:string,deny:()=>void,large?:boolean}} props */
export function Preview({ id, deny, large }) {
  const { data, error, retry } = useDirectory(getPreview, id, deny);
  const [failed, setFailed] = useState(false);
  if (error || failed) {
    return (
      <span className="media-fallback">
        Нет превью
        {large && (
          <button
            type="button"
            className="plain"
            onClick={() => {
              setFailed(false);
              retry();
            }}
          >
            Повторить
          </button>
        )}
      </span>
    );
  }
  if (!data) {
    return <span className="media-fallback">Загрузка…</span>;
  }
  return (
    <BlobImage
      blob={data}
      alt=""
      onError={() => {
        setFailed(true);
      }}
    />
  );
}

/** @param {{children:import('react').ReactNode}} props */
export function MediaPreview({ children }) {
  const [light, setLight] = useState(false);
  return (
    <>
      <div className={light ? 'media-preview light' : 'media-preview'}>
        {children}
      </div>
      <button
        type="button"
        className="media-light"
        aria-pressed={light}
        onClick={() => {
          setLight(!light);
        }}
      >
        Светлый фон
      </button>
    </>
  );
}
