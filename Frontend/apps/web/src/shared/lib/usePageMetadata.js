// Модуль usePageMetadata.js — операции раздела lib.
import { useEffect } from 'react';
import { gameTitle } from '../config/index.js';

// usePageMetadata — управляет состоянием страницу Metadata.
// Вход: title — заголовок материала; description — Description.
// Результат: значение для вызывающего кода.
/** @param {string} title @param {string} description */
export function usePageMetadata(title, description) {
  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    const previousTitle = document.title;
    const previousDescription = meta?.getAttribute('content');
    document.title = title ? title + ' | ' + gameTitle : gameTitle;
    meta?.setAttribute('content', description);
    return () => {
      document.title = previousTitle;
      if (previousDescription != null) {
        meta?.setAttribute('content', previousDescription);
      }
    };
  }, [title, description]);
}
