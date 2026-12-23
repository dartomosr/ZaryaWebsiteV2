// Модуль UpdateTopicSelect.jsx — операции раздела controls.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

// UpdateTopicSelect — отображает выбор темы выпуска.
// Вход: titles; value — текущее значение; onChange — обработка изменения.
// Результат: разметка React для UpdateTopicSelect.
/** @param {{titles: string[], value: string, onChange: (topic: string) => void}} props */
export function UpdateTopicSelect({ titles, value, onChange }) {
  const id = useId();
  const trigger = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const menu = useRef(/** @type {HTMLUListElement | null} */ (null));
  const [active, setActive] = useState(-1);
  const open = active >= 0;
  const options = ['', ...titles];
  const selected = options.indexOf(value);

  useLayoutEffect(() => {
    const list = menu.current;
    const button = trigger.current;
    if (!open || !list || !button) {
      return undefined;
    }
    const position = () => {
      const { top, bottom } = button.getBoundingClientRect();
      const below = window.innerHeight - bottom;
      const above = below < list.scrollHeight + 16 && top > below;
      list.dataset.above = String(above);
      list.style.maxHeight = Math.max(0, (above ? top : below) - 16) + 'px';
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, { passive: true });
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position);
    };
  }, [open]);

  useLayoutEffect(() => {
    const list = menu.current;
    const item = list?.children[active];
    if (list && item instanceof HTMLElement) {
      const bottom = item.offsetTop + item.offsetHeight;
      if (item.offsetTop < list.scrollTop) {
        list.scrollTop = item.offsetTop;
      } else if (bottom > list.scrollTop + list.clientHeight) {
        list.scrollTop = bottom - list.clientHeight;
      }
    }
  }, [active]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    function dismiss(/** @type {PointerEvent} */ event) {
      if (
        event.target instanceof Node &&
        !trigger.current?.parentElement?.contains(event.target)
      ) {
        setActive(-1);
      }
    }
    document.addEventListener('pointerdown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [open]);

  // choose — применяет выбранное значение.
  // Вход: index — позиция элемента.
  // Результат: без возвращаемого значения.
  function choose(/** @type {number} */ index) {
    onChange(options[index]);
    setActive(-1);
    trigger.current?.focus({ preventScroll: true });
  }

  // navigate — переходит к выбранному элементу.
  // Вход: event — событие интерфейса.
  // Результат: без возвращаемого значения.
  function navigate(
    /** @type {import('react').KeyboardEvent<HTMLButtonElement>} */ event,
  ) {
    const current = open ? active : selected;
    switch (event.key) {
      case 'ArrowDown':
        setActive(Math.min(current + 1, titles.length));
        break;
      case 'ArrowUp':
        setActive(Math.max(current - 1, 0));
        break;
      case 'Home':
        setActive(0);
        break;
      case 'End':
        setActive(titles.length);
        break;
      case 'Escape':
        if (!open) {
          return;
        }
        setActive(-1);
        break;
      case 'Enter':
      case ' ':
        if (!open) {
          return;
        }
        choose(active);
        break;
      default: {
        if (
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.key.length !== 1
        ) {
          return;
        }
        // Repeating the initial cycles through «Изменения» and «Исправления».
        const initial = event.key.toLocaleLowerCase('ru');
        for (let step = 1; step <= options.length; step++) {
          const index = (current + step) % options.length;
          if (
            (options[index] || 'Все темы')
              .toLocaleLowerCase('ru')
              .startsWith(initial)
          ) {
            setActive(index);
            break;
          }
        }
      }
    }
    event.preventDefault();
  }

  return (
    <div className="updates-controls__topic">
      <button
        type="button"
        className="updates-topic"
        role="combobox"
        aria-label="Тема"
        aria-controls={id}
        aria-describedby={id + '-value'}
        aria-expanded={open}
        aria-activedescendant={open ? id + '-' + active : undefined}
        ref={trigger}
        data-filtered={Boolean(value)}
        onClick={() => {
          setActive(open ? -1 : selected);
        }}
        onBlur={() => {
          setActive(-1);
        }}
        onKeyDown={navigate}
      >
        <span id={id + '-value'}>{value || 'Все темы'}</span>
      </button>
      <ul
        className="updates-topic__menu"
        id={id}
        ref={menu}
        role="listbox"
        aria-label="Тема"
        aria-hidden={!open}
        onMouseDown={(event) => {
          event.preventDefault();
        }}
      >
        {options.map((option, index) => {
          return (
            <li
              key={option}
              id={id + '-' + index}
              role="option"
              aria-selected={value === option}
              data-active={index === active}
              onPointerMove={(event) => {
                if (open && event.pointerType === 'mouse') {
                  setActive(index);
                }
              }}
              onClick={() => {
                choose(index);
              }}
            >
              <span>{option || 'Все темы'}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
