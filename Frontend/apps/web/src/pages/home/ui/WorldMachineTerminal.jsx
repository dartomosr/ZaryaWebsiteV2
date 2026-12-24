// Модуль WorldMachineTerminal.jsx — операции раздела ui.
import { useCallback, useRef, useState } from 'react';
import './world-machine-terminal.css';

// WorldMachineTerminal открывает диалог и загружает Мировую Машину по нажатию.
// Вход: нет параметров.
// Результат: разметка React для WorldMachineTerminal.
export default function WorldMachineTerminal() {
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const triggerRef = useRef(/** @type {HTMLButtonElement | null} */ (null));

  const [Machine, setMachine] = useState(
    () =>
      /** @type {typeof import('../machine/Machine.jsx').default|null} */ (
        null
      ),
  );
  const [failed, setFailed] = useState(false);
  const attempt = useRef(0);
  const fail = useCallback(() => {
    setFailed(true);
    setMachine(null);
  }, []);
  function connect() {
    const id = ++attempt.current;
    setFailed(false);
    import('../machine/Machine.jsx')
      .then((module) => {
        if (attempt.current === id) {
          setMachine(() => module.default);
        }
      })
      .catch(() => {
        if (attempt.current === id) {
          fail();
        }
      });
  }
  function launch() {
    const dialog = dialogRef.current;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!dialog || !rect) {
      return;
    }
    dialog.showModal();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dialog.animate(
        [
          {
            transform:
              'translate(' +
              (rect.x + rect.width / 2 - innerWidth / 2) +
              'px,' +
              (rect.y + rect.height / 2 - innerHeight / 2) +
              'px) scale(' +
              rect.width / innerWidth +
              ',' +
              rect.height / innerHeight +
              ')',
            filter: 'brightness(2)',
          },
          { transform: 'none', filter: 'brightness(1)' },
        ],
        { duration: 480, easing: 'cubic-bezier(.5,0,.2,1)' },
      );
    }
    connect();
  }
  function close() {
    const dialog = dialogRef.current;
    if (!dialog?.open) {
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dialog.close();
      return;
    }
    const animation = dialog.animate(
      [
        { transform: 'scaleY(1)' },
        { transform: 'scaleY(.005)', filter: 'brightness(4)', offset: 0.75 },
        { transform: 'scale(.02,.005)', opacity: 0 },
      ],
      { duration: 230 },
    );
    animation.onfinish = () => dialog.close();
  }
  return (
    <>
      <button
        ref={triggerRef}
        className="world-machine-terminal"
        type="button"
        aria-haspopup="dialog"
        aria-labelledby="world-machine-action"
        aria-describedby="world-machine-description"
        onClick={launch}
      >
        <span
          className="world-machine-terminal__engraving"
          aria-hidden="true"
        >
          ЗАРЯ
        </span>
        <span className="world-machine-terminal__screen">
          <span className="world-machine-terminal__readout">
            <span
              id="world-machine-description"
              className="world-machine-terminal__description"
            >
              Об игре
            </span>
            <span
              className="world-machine-terminal__status"
              aria-hidden="true"
            >
              <span className="world-machine-terminal__status-idle">
                &gt; СТАТУС: ОЖИДАНИЕ_
              </span>
              <span className="world-machine-terminal__status-ready">
                &gt; СТАТУС: ДОСТУП ОТКРЫТ_
              </span>
            </span>
          </span>
          <span
            id="world-machine-action"
            className="world-machine-terminal__action"
          >
            Открыть терминал
            <span
              className="world-machine-terminal__arrow"
              aria-hidden="true"
            >
              ›
            </span>
          </span>
        </span>
      </button>

      <dialog
        ref={dialogRef}
        className="world-machine-dialog"
        aria-label="Мировая Машина"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={(event) => {
          // Событие закрытия может прийти уже после повторного запуска.
          if (event.currentTarget.open) {
            return;
          }
          attempt.current++;
          setMachine(null);
          setFailed(false);
          triggerRef.current?.focus({ preventScroll: true });
        }}
      >
        <button
          type="button"
          className="wm-close"
          onClick={close}
          aria-label="Закрыть"
          title="Закрыть · Esc"
        >
          ×
        </button>
        {Machine && <Machine onError={fail} />}
        {!Machine && !failed && (
          <div
            role="status"
            className="wm-boot"
          >
            Инициализация Мировой Машины…
          </div>
        )}
        {failed && (
          <div
            role="alert"
            className="wm-boot"
          >
            Сбой инициализации
            <button
              type="button"
              onClick={connect}
            >
              Повторить
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
