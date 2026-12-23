// Модуль VersionDetail.jsx — операции раздела timeline.
/** @typedef {import('../../../../entities/update/index.js').UpdateListItem} UpdateListItem */
const NEIGHBOR_COUNT = 4;

// VersionDetail — отображает сведения о версии.
// Вход: items — коллекция для отображения; active; aimIndex; isAiming; slide; detail.
// Результат: разметка React для VersionDetail.
/**
 * @param {{
 *   items:UpdateListItem[], active:UpdateListItem, aimIndex:number, isAiming:boolean,
 *   slide:boolean, detail:import('react').Ref<HTMLDivElement>
 * }} props
 */
export function VersionDetail({
  items,
  active,
  aimIndex,
  isAiming,
  slide,
  detail,
}) {
  const start = Math.max(0, aimIndex - NEIGHBOR_COUNT);
  return (
    <div
      ref={detail}
      className="updates-detail"
      aria-hidden="true"
      data-aiming={isAiming}
    >
      <div className="updates-detail__window">
        <div
          className="updates-detail__track"
          data-slide={slide}
        >
          {aimIndex >= 0 &&
            items.slice(start, aimIndex + NEIGHBOR_COUNT + 1).map((item, i) => {
              const offset = start + i - aimIndex;
              return (
                <div
                  key={item.id}
                  className="updates-detail__mark"
                  data-center={offset === 0}
                  data-reading={item.id === active.id}
                  style={{ transform: 'translateY(' + offset * 100 + '%)' }}
                >
                  <span>{item.version ?? item.title}</span>
                </div>
              );
            })}
        </div>
        {aimIndex >= 0 && (
          <div className="updates-detail__focus">
            <span>{items[aimIndex].version ?? items[aimIndex].title}</span>
          </div>
        )}
      </div>
    </div>
  );
}
