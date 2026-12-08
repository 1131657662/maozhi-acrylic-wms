import { Button, Form, Select, Space } from 'antd';
import { cycleTypeLabels } from '@wms/contracts';
import { MasterSelect } from '../master-data/select';
import { spacing } from '../../theme/design-tokens';
import { cyclePageCopy as copy } from './copy';
import type { CycleLayer, CycleListState, CycleType } from './list-params';

export interface CycleFilterValues {
  warehouseCode?: string;
  inventoryLayer?: CycleLayer;
  cycleType?: CycleType;
}

const WAREHOUSE_WIDTH = spacing[24] * 10;
const SELECT_WIDTH = spacing[24] * 6;

export function CycleFilters(props: {
  state: CycleListState;
  busy: boolean;
  submit: (values: CycleFilterValues) => void;
  reset: () => void;
  advanced: () => void;
}) {
  return (
    <Form<CycleFilterValues>
      layout="vertical"
      initialValues={{
        warehouseCode: props.state.warehouseCode,
        inventoryLayer: props.state.inventoryLayer,
        cycleType: props.state.cycleType,
      }}
      onFinish={props.submit}
      aria-label={copy.query}
    >
      <div
        style={{
          alignItems: 'flex-end',
          display: 'flex',
          flexWrap: 'nowrap',
          gap: spacing[16],
          minWidth: 0,
        }}
      >
        <Form.Item name="warehouseCode" label={copy.filterWarehouse} style={{ marginBottom: 0, width: WAREHOUSE_WIDTH }}>
          <MasterSelect catalog="warehouses" canCreate={false} placeholder={copy.filterWarehouse} />
        </Form.Item>
        <Form.Item name="inventoryLayer" label={copy.filterLayer} style={{ marginBottom: 0, width: SELECT_WIDTH }}>
          <Select
            aria-label={copy.filterLayer}
            allowClear
            placeholder={copy.allLayers}
            options={[
              { value: 'aggregate', label: copy.layerAggregate },
              { value: 'bucket', label: copy.layerBucket },
            ]}
          />
        </Form.Item>
        <Form.Item name="cycleType" label={copy.filterCycleType} style={{ marginBottom: 0, width: SELECT_WIDTH }}>
          <Select
            aria-label={copy.filterCycleType}
            allowClear
            placeholder={copy.allCycleTypes}
            options={Object.entries(cycleTypeLabels).map(([value, label]) => ({ value, label }))}
          />
        </Form.Item>
        <Space size={spacing[8]} style={{ paddingBlockEnd: 0 }}>
          <Button type="primary" htmlType="submit" loading={props.busy}>
            {copy.query}
          </Button>
          <Button onClick={props.reset} disabled={props.busy}>
            {copy.reset}
          </Button>
          <Button type="link" onClick={props.advanced}>
            {copy.advanced}
          </Button>
        </Space>
      </div>
    </Form>
  );
}
