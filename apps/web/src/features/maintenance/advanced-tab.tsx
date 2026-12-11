import { Alert, Collapse, Tag } from 'antd';
import { Card, SectionTitle } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { BucketSwitchTab } from '../stock/bucket-switch/bucket-switch-tab';
import { maintenanceCopy as t } from './copy';

/** P12-3 高级 tab：库存切换是危险区，默认折叠；页面只做入口编排，不改切换 API/写链。 */
export function AdvancedTab() {
  return (
    <div data-testid="maintenance-advanced" style={{ display: 'grid', gap: spacing[16] }}>
      <Alert type="warning" showIcon title={t.advanced.warning} />
      <Collapse
        data-testid="advanced-bucket-switch"
        items={[
          {
            key: 'bucket-switch',
            label: (
              <span style={{ display: 'grid', gap: spacing[4] }}>
                <strong>{t.advanced.title}</strong>
                <span style={{ opacity: 0.75 }}>{t.advanced.description}</span>
              </span>
            ),
            children: <BucketSwitchTab />,
          },
        ]}
      />
      <Card
        title={<SectionTitle title={t.advanced.checkTitle} />}
        extra={<Tag color="error">{t.advanced.notReady}</Tag>}
      >
        <div style={{ display: 'grid', gap: spacing[8] }}>
          <span style={{ opacity: 0.75 }}>{t.advanced.checkHint}</span>
          {t.advanced.checks.map((label) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: spacing[16] }}>
              <span>{label}</span>
              <Tag>{t.advanced.unconfirmed}</Tag>
            </div>
          ))}
        </div>
      </Card>
      <Alert type="info" showIcon title={t.advanced.footer} />
    </div>
  );
}
