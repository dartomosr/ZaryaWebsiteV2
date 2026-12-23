// Модуль VersionRail.jsx — операции раздела timeline.
/** @typedef {import('../../../../entities/update/index.js').UpdateListItem} UpdateListItem */
/** @typedef {ReturnType<typeof import('../../model/version-info.js').buildVersionScale>} VersionScale */

// VersionRail — отображает шкалу выпусков.
// Вход: items — коллекция для отображения; active; marks; rail; preview — открывает предпросмотр; jump; navigateRail.
// Результат: разметка React для VersionRail.
/**
 * @param {{
 *   items: UpdateListItem[], active:UpdateListItem, marks:VersionScale['marks'],
 *   rail:import('react').Ref<HTMLDivElement>,
 *   preview:ReturnType<typeof import('./useTimelinePreview.js').useTimelinePreview>,
 *   jump:(id:string)=>void,
 *   navigateRail:(event:import('react').KeyboardEvent<HTMLDivElement>)=>void
 * }} props
 */
export function VersionRail({
  items,
  active,
  marks,
  rail,
  preview,
  jump,
  navigateRail,
}) {
  const {
    aimId,
    startBrowsing,
    endBrowsing,
    focusTick,
    movePointer,
    leavePointer,
    stopWheel,
  } = preview;
  return (
    <nav
      className="updates-rail"
      aria-label="Шкала версий"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          endBrowsing();
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
      tabIndex={-1}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') {
          startBrowsing();
        }
      }}
      onPointerLeave={(event) => {
        if (!event.currentTarget.querySelector('button:focus-visible')) {
          endBrowsing();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          endBrowsing();
        }
      }}
    >
      <div className="updates-rail__position">
        <span>На экране</span>
        <strong>{active.version ?? active.title}</strong>
        <span className="updates-rail__hint">Колесо для выбора</span>
      </div>
      <div
        className="updates-rail__scroll"
        ref={rail}
        onKeyDown={navigateRail}
        onFocus={focusTick}

        onPointerDown={stopWheel}
        onPointerMove={movePointer}
        onPointerLeave={leavePointer}
      >
        {items.map((item, index) => {
          const { branch, isBranchMark } = marks[index];
          const label = item.version ?? item.title;
          return (
            <button
              type="button"
              key={item.id}
              className={
                isBranchMark
                  ? 'updates-rail__tick updates-rail__tick--branch'
                  : 'updates-rail__tick'
              }
              aria-label={
                isBranchMark
                  ? `Ветка ${branch}: перейти к ${label}`
                  : `Перейти к версии ${label}`
              }
              aria-current={active.id === item.id ? 'true' : undefined}
              tabIndex={item.id === (aimId || active.id) ? 0 : -1}
              data-aim-id={item.id}
              data-target={aimId === item.id}
              data-reading={active.id === item.id}
              onClick={() => {
                jump(item.id);
              }}
            >
              {isBranchMark && <span>{branch}</span>}
              {aimId === item.id && <strong>{label}</strong>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
