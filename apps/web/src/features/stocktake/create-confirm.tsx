import { Alert, Button, Modal, Typography } from 'antd';
import { spacing } from '../../theme/design-tokens';
import { stocktakePageCopy as copy } from './copy';

export interface StocktakeStartSummary {
  warehouseName: string;
  layerLabel: string;
  modeLabel: string;
  scopeLabel: string;
}

/**
 * 「确认盘点范围」二次核对对话框（P17 新建盘点；OVR-8 A1：短确认由 Drawer 改为 Dialog）。
 * 唯一提交入口在这里：页面表单只负责打开本对话框，确认后才由调用方 POST 建单。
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
    <Modal
      open
      title={copy.create.startTitle}
      width={520}
      onCancel={busy ? undefined : onClose}
      closable={{ disabled: busy }}
      mask={{ closable: !busy }}
      keyboard={!busy}
      footer={[
        <Button key="cancel" disabled={busy} onClick={onClose}>
          {copy.create.cancel}
        </Button>,
        <Button key="ok" type="primary" autoFocus loading={busy} onClick={onConfirm}>
          {copy.create.startButton}
        </Button>,
      ]}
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
      </div>
    </Modal>
  );
}
