// Модуль MediaPage.jsx — операции раздела ui.
import { MediaPicker } from '../../../shared/media/index.js';

// MediaPage — отображает медиатеку.
// Вход: access — доступные действия.
// Результат: разметка React для MediaPage.
/** @param {import('@zarya/ui').StaffContext} access */
export function MediaPage(access) {
  return <MediaPicker deny={access.deny} />;
}
