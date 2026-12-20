import { useState } from 'react';
import { useDirectory } from '../../useDirectory.js';
import { listMedia } from '../api/media.js';

/** @typedef {import('../api/media.js').MediaAsset} MediaAsset */
/** @param {()=>void} deny */
export function useMedia(deny) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState('');
  const [selected, select] = useState('');
  const [uploaded, setUploaded] = useState(
    /** @type {MediaAsset|null} */ (null),
  );
  const [notice, setNotice] = useState('');
  const { data, error, retry } = useDirectory(listMedia, page, deny);
  const items = data?.items ?? [];
  const query = search.trim().toLowerCase();
  const filtered = items.filter((item) => {
    return (
      (!format || item.mimeType === format) &&
      item.fileName.toLowerCase().includes(query)
    );
  });
  const active =
    filtered.find((item) => item.id === selected) ?? uploaded ?? filtered[0];

  function clearNotice() {
    setNotice('');
    setUploaded(null);
  }
  /** @param {number} value */
  function navigate(value) {
    setPage(value);
    select('');
    setSearch('');
    setFormat('');
    clearNotice();
  }
  /** @param {MediaAsset} asset */
  function onUploaded(asset) {
    navigate(1);
    setUploaded(asset);
    select(asset.id);
    setNotice('Загружено: ' + asset.fileName + '. Файл доступен в медиатеке.');
    if (page === 1) {
      retry();
    }
  }
  function onDeleted() {
    if (items.length === 1 && page > 1) {
      navigate(page - 1);
    } else {
      clearNotice();
      select('');
      retry();
    }
    setNotice('Изображение удалено.');
  }
  return {
    page,
    search,
    setSearch,
    format,
    setFormat,
    select,
    notice,
    clearNotice,
    data,
    error,
    retry,
    filtered,
    active,
    navigate,
    onUploaded,
    onDeleted,
  };
}
