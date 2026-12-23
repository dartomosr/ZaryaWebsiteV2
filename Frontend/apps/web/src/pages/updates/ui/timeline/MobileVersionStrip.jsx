// Модуль MobileVersionStrip.jsx — операции раздела timeline.
/** @typedef {import('../../../../entities/update/index.js').UpdateListItem} UpdateListItem */

// MobileVersionStrip — отображает мобильную шкалу версий.
// Вход: items — коллекция для отображения; activeBranch; branches; mobile; jump.
// Результат: разметка React для MobileVersionStrip.
/**
 * @param {{
 *   items:UpdateListItem[], activeBranch:string, branches:Map<string,number>,
 *   mobile:import('react').Ref<HTMLDivElement>, jump:(id:string)=>void
 * }} props
 */
export function MobileVersionStrip({
  items,
  activeBranch,
  branches,
  mobile,
  jump,
}) {
  return (
    <nav
      className="updates-strip"
      aria-label="Переход по веткам"
    >
      <div
        className="updates-strip__scroll"
        ref={mobile}
      >
        {[...branches].map(([branch, index]) => {
          return (
            <button
              type="button"
              key={branch}
              aria-current={branch === activeBranch ? 'true' : undefined}
              onClick={() => {
                jump(items[index].id);
              }}
            >
              {branch}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
