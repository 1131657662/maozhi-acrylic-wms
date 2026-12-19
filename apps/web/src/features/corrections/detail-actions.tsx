import { Button, Card, Space } from 'antd';
import type { CorrectionKind } from '@wms/contracts';
import { CorrectionDrawer } from './drawer';
import { useOpenCorrection } from './use-open-correction';

/**
 * 详情页单据操作（数量更正）。B9 起打印入口统一在详情页头：
 * 入库/出库打印按单据入口注册，操作员也可用；此处不再放「打印暂不可用」占位。
 */
export function CorrectionDetailActions({
  kind,
  id,
  number,
  allowed,
  primary = true,
  hideUnavailable = false,
  inline = false,
}: {
  kind: CorrectionKind;
  id: string;
  number: string;
  allowed: boolean;
  primary?: boolean;
  hideUnavailable?: boolean;
  inline?: boolean;
}) {
  const target = { kind, id },
    correction = useOpenCorrection(target);
  if (hideUnavailable && !allowed) return null;
  const controls = (
    <>
      <Space>
        {(!hideUnavailable || allowed) && (
          <Button
            type={allowed && primary ? 'primary' : 'default'}
            disabled={!allowed}
            loading={correction.loading}
            onClick={() => void correction.open()}
          >
            数量更正
          </Button>
        )}
      </Space>
      {correction.snapshot && (
        <CorrectionDrawer target={target} number={number} initial={correction.snapshot} onClose={correction.close} />
      )}
    </>
  );
  return inline ? (
    controls
  ) : (
    <Card title="单据操作" data-testid="document-bottom-actions">
      {controls}
    </Card>
  );
}
