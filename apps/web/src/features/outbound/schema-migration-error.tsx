import { Alert } from 'antd';
import { friendlyError, safeBusinessMessage } from '../../api/errors';
import { shipmentCopy } from './shipment-copy';

/**
 * P21 F-02：旧库（未应用 061）显式写柜号时，API 409 SCHEMA_NOT_MIGRATED 带中文迁移原因。
 * 只识别 061 迁移原因（与既有 049/057 页面用 serverMessage 识别迁移的口径一致），
 * 其他 409（并发冲突、TRIP_VEHICLE_UNCHANGED 等）保持既有通用提示，不吞掉。
 */
export function schemaNotMigratedMessage(error: unknown): string | undefined {
  if (error == null) return undefined;
  const info = friendlyError(error);
  if (info.status !== 409 || !/未应用\s*061/.test(info.serverMessage)) return undefined;
  return safeBusinessMessage(info.serverMessage, info.message);
}

/** 迁移类 409 的专用错误展示：显示服务端迁移原因 + 保留输入/可重试提示，不叠加通用冲突文案。 */
export function SchemaNotMigratedAlert({ error }: { error: unknown }) {
  const message = schemaNotMigratedMessage(error);
  if (!message) return null;
  return (
    <Alert
      type="error"
      showIcon
      title={message}
      description={shipmentCopy.schemaNotMigratedHint}
      data-testid="schema-not-migrated-error"
    />
  );
}
