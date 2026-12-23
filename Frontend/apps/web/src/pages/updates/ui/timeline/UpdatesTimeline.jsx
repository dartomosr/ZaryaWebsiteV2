// Модуль UpdatesTimeline.jsx — операции раздела timeline.
import { useMemo, useState } from 'react';
import { useTimelineReading } from './useTimelineReading.js';
import { useTimelinePreview } from './useTimelinePreview.js';
import { useTimelineNavigation } from './useTimelineNavigation.js';
import { TimelineEntries } from './TimelineEntries.jsx';
import { VersionDetail } from './VersionDetail.jsx';
import { VersionRail } from './VersionRail.jsx';
import { MobileVersionStrip } from './MobileVersionStrip.jsx';
import { buildVersionScale } from '../../model/version-info.js';

/** @typedef {import('../../../../entities/update/index.js').UpdateListItem} UpdateListItem */

// UpdatesTimeline — отображает хронологию выпусков.
// Вход: items — коллекция для отображения; detailed; restoreId; onOpenUpdate.
// Результат: разметка React для UpdatesTimeline.
/** @param {{ items: UpdateListItem[], detailed: boolean, restoreId?: string, onOpenUpdate?: (id:string)=>void }} props */
export function UpdatesTimeline({ items, detailed, restoreId, onOpenUpdate }) {
  const [browsing, setBrowsing] = useState(false);
  const { list, rail, detail, mobile, activeId } = useTimelineReading(
    items,
    browsing,
    detailed,
  );
  const { branches, marks, indexById } = useMemo(() => {
    return buildVersionScale(items);
  }, [items]);
  const activeIndex = indexById.get(activeId) ?? 0;
  const active = items[activeIndex];
  const activeBranch = marks[activeIndex].branch;

  const preview = useTimelinePreview({
    items,
    indexById,
    rail,
    browsing,
    setBrowsing,
  });
  const { isAiming } = preview;
  const { jump, navigateRail } = useTimelineNavigation({
    list,
    indexById,
    detailed,
    restoreId,
    stopPointer: preview.stopPointer,
    finishPreview: preview.finishPreview,
  });
  return (
    <>
      <VersionDetail
        detail={detail}
        items={items}
        active={active}
        aimIndex={preview.aimIndex}
        isAiming={isAiming}
        slide={preview.slide}
      />
      <VersionRail
        rail={rail}
        items={items}
        active={active}
        marks={marks}
        preview={preview}
        jump={jump}
        navigateRail={navigateRail}
      />
      <MobileVersionStrip
        mobile={mobile}
        items={items}
        activeBranch={activeBranch}
        branches={branches}
        jump={jump}
      />
      <ol
        className="updates-timeline"
        ref={list}
        data-aiming={isAiming}
        aria-label="Опубликованные обновления"
        role="list"
      >
        <TimelineEntries
          onOpenUpdate={onOpenUpdate}
          detailed={detailed}
          items={items}
          marks={marks}
        />
      </ol>
    </>
  );
}
