// Модуль useMedia.js — операции раздела model.
import { useState } from 'react';
import { useDirectory } from '../../useDirectory.js';
import { listMedia } from '../api/media.js';

// useMedia — управляет состоянием медиатеку.
// Вход: deny — Deny.
// Результат: объект с полями page, search, setSearch, format, setFormat, select, notice, clearNotice, data, error, retry, filtered, active, navigate, onUploaded, onDeleted.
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

  // clearNotice — очищает Notice.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function clearNotice() {
    setNotice('');
    setUploaded(null);
  }
  // navigate — переходит к выбранному элементу.
  // Вход: value — проверяемое значение.
  // Результат: без возвращаемого значения.
  /** @param {number} value */
  function navigate(value) {
    setPage(value);
    select('');
    setSearch('');
    setFormat('');
    clearNotice();
  }
  // onUploaded — принимает результат загрузки файла.
  // Вход: asset — медиафайл.
  // Результат: без возвращаемого значения.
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
  // onDeleted — обновляет состояние после удаления.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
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
