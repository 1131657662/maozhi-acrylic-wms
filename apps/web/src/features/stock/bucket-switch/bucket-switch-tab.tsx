import { Alert } from 'antd';
import { spacing } from '../../../theme/design-tokens';
import { SwitchCellSection } from './cell-section';
import { switchCopy as t } from './copy';
import { SwitchRunSection } from './run-section';

/** 系统维护页「库存切换」页签：默认保留聚合层的说明 + 可切库存 + 切换运行。 */
export function BucketSwitchTab() {
  return (
    <div style={{ display: 'grid', gap: spacing[24] }}>
      <Alert type="info" showIcon title={t.policy} />
      <SwitchCellSection />
      <SwitchRunSection />
    </div>
  );
}
