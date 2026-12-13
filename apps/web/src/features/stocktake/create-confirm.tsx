import { Alert, Button, Drawer, Typography } from 'antd';
import { spacing } from '../../theme/design-tokens';
import { stocktakePageCopy as copy } from './copy';

export interface StocktakeStartSummary {
  warehouseName: string;
  layerLabel: string;
  modeLabel: string;
  scopeLabel: string;
}

/**
 * 「确认盘点范围」二次核对抽屉（P17 新建盘点）。
 * 唯一提交入口在这里：页面表单只负责打开本抽屉，确认后才由调用方 POST 建单。
 */
export function StocktakeStartConfirm({
  summary,
  busy,
  onClose,
  onConfirm,
}: {
  summary: StocktakeStartSummary;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Drawer
      open
      title={copy.create.startTitle}
      size={520}
      onClose={busy ? undefined : onClose}
      closable={{ disabled: busy }}
      mask={{ closable: !busy }}
      keyboard={!busy}
    >
      <div data-testid="stocktake-start-confirm" style={{ display: 'grid', gap: spacing[16] }}>
        <Alert
          type="warning"
          showIcon
          title={`${summary.warehouseName} · ${summary.layerLabel} · ${summary.modeLabel} · ${summary.scopeLabel}`}
        />
        <Typography.Paragraph style={{ marginBlockEnd: 0 }}>{copy.create.startWarning}</Typography.Paragraph>
        <Typography.Paragraph type="secondary" style={{ marginBlockEnd: 0 }}>
          {copy.create.startHint}
        </Typography.Paragraph>
        <Button type="primary" autoFocus block loading={busy} onClick={onConfirm}>
          {copy.create.startButton}
        </Button>
        <Button block disabled={busy} onClick={onClose}>
          {copy.create.cancel}
        </Button>
      </div>
    </Drawer>
  );
}
