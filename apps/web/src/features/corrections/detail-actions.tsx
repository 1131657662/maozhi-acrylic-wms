import { businessCopy } from '../../business-copy';
import { Button, Card, Space, Tooltip } from 'antd';
import type { CorrectionKind } from '@wms/contracts';
import { CorrectionDrawer } from './drawer';
import { useOpenCorrection } from './use-open-correction';

export function CorrectionDetailActions({
  kind,
  id,
  number,
  allowed,
  primary = true,
  hideUnavailable = false,
  hidePrint = false,
  inline = false,
}: {
  kind: CorrectionKind;
  id: string;
  number: string;
  allowed: boolean;
  primary?: boolean;
  hideUnavailable?: boolean;
  hidePrint?: boolean;
  inline?: boolean;
}) {
  const target = { kind, id },
    correction = useOpenCorrection(target);
  if (hidePrint && hideUnavailable && !allowed) return null;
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
        {!hidePrint && (
          <Tooltip
            trigger={['hover', 'focus']}
            title={kind === 'inbound' ? businessCopy.inboundPrintUnavailable : businessCopy.correctionsDetailActions1}
          >
            <span tabIndex={0}>
              <Button disabled>打印</Button>
            </span>
          </Tooltip>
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
