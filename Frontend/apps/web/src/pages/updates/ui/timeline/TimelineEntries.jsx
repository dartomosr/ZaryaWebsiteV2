// Модуль TimelineEntries.jsx — операции раздела timeline.
import { memo } from 'react';
import { UpdateCard } from '../../../../entities/update/index.js';
import { DetailedUpdate } from '../detailed-update/DetailedUpdate.jsx';
// Entries — отображает элементы истории.
// Вход: items — коллекция для отображения; marks; detailed; onOpenUpdate.
// Результат: разметка React для Entries.
/** @typedef {import('../../../../entities/update/index.js').UpdateListItem} UpdateListItem */
/** @typedef {ReturnType<typeof import('../../model/version-info.js').buildVersionScale>} VersionScale */
/**
 * @param {{
 *   items: UpdateListItem[],
 *   marks: VersionScale['marks'],
 *   detailed: boolean,
 *   onOpenUpdate?: (id:string)=>void,
 * }} props
 */
function Entries({ items, marks, detailed, onOpenUpdate }) {
  // renderTimelineEntry — формирует разметку Timeline элемент списка.
  // Вход: item — текущая запись.
  // Результат: результат операции renderTimelineEntry.
  /** @param {UpdateListItem} item */
  function renderTimelineEntry(item) {
    if (detailed) {
      return (
        <DetailedUpdate
          item={item}
          onOpen={onOpenUpdate}
        />
      );
    }

    return (
      <UpdateCard
        item={item}
        headingLevel={2}
        onOpen={onOpenUpdate}
      />
    );
  }

  return (
    <>
      {items.map((item, index) => {
        return (
          <li
            key={item.id}
            data-update-id={item.id}
            data-scale={marks[index].type}
            tabIndex={-1}
          >
            {renderTimelineEntry(item)}
          </li>
        );
      })}
    </>
  );
}
export const TimelineEntries = memo(Entries);
