import { useRef, useState } from 'react';
import { Button, Dropdown } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import type { CycleCountRow } from '@wms/contracts';
import { CycleCountPostPanel } from './post-panel';
import { cyclePageCopy as copy } from './copy';
import { useFocusReturn } from '../stock/use-focus-return';

export function CycleCountActionBar({
  row,
  onVoid,
}: {
  row: CycleCountRow;
  onVoid: (trigger?: HTMLElement | null) => void;
}) {
  const bucket = row.inventoryLayer === 'bucket';
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const openingOverlay = useRef(false);
  const focus = useFocusReturn<HTMLButtonElement>();
  return (
    <div className="cycle-count-action-bar" data-testid="cycle-count-action-bar">
      <span>
        {copy.detail.footerProgress(
          row.recordedCount,
          row.lineCount,
          bucket ? copy.detail.unitBucket : copy.detail.unitLine,
          row.lockedCellCount,
        )}
      </span>
      <div className="cycle-count-action-bar-actions">
        <Dropdown
          trigger={['click']}
          open={moreOpen}
          onOpenChange={(next) => {
            if (next) focus.remember(moreRef.current);
            setMoreOpen(next);
            if (!next) {
              if (!openingOverlay.current) focus.returnFocus();
              openingOverlay.current = false;
            }
          }}
          menu={{
            items: [
              {
                key: 'void',
                danger: true,
                label: copy.void,
                onClick: () => {
                  openingOverlay.current = true;
                  setMoreOpen(false);
                  onVoid(moreRef.current);
                },
              },
            ],
            onKeyDown: (event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              setMoreOpen(false);
              focus.returnFocus();
            },
          }}
        >
          <Button
            ref={moreRef}
            aria-label={copy.detail.more}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => focus.remember(moreRef.current)}
          >
            {copy.detail.more} <DownOutlined aria-hidden />
          </Button>
        </Dropdown>
        <CycleCountPostPanel id={row.id} label={copy.detail.post} />
      </div>
    </div>
  );
}
