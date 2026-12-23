// Модуль PickerDialog.jsx — операции раздела ui.
import { useLayoutEffect, useRef } from 'react';
import { StaffIcon } from '@zarya/ui';
import { MediaPicker } from './MediaPicker.jsx';
// PickerDialog — отображает окно выбора файла.
// Вход: label — подпись элемента; deny; close — закрытие формы; choose; children — вложенные элементы.
// Результат: разметка React для PickerDialog.
/** @param {{label:string,deny:()=>void,close:()=>void,choose:(asset:import("../api/media.js").MediaAsset)=>void,children?:import("react").ReactNode}} props */
export function PickerDialog({ label, deny, close, choose, children }) {
  const ref = useRef(/** @type {HTMLDialogElement|null} */ (null));
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={
        children
          ? 'md-dialog media-caption-dialog'
          : 'md-dialog media-picker-dialog'
      }
      aria-label={label}
      onCancel={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        ) {
          close();
        }
      }}
    >
      <button
        type="button"
        className="media-close"
        aria-label="Закрыть"
        onClick={close}
      >
        <StaffIcon name="close" />
      </button>
      {children ?? (
        <MediaPicker
          deny={deny}
          onChoose={choose}
          onClose={close}
        />
      )}
    </dialog>
  );
}
