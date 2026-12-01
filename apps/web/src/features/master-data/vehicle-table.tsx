import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { notifyError } from '../../api/error-events';
import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Popconfirm, Space } from 'antd';
import { ProTable } from '@ant-design/pro-components';
import type { Vehicle } from '@wms/contracts';
import { vehicleKeys } from './vehicle-keys';
import { useUpdateVehicle } from './use-update-vehicle';
import { VehicleEditor } from './vehicle-editor';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
export function VehicleTable() {
  const admin = useIsAdmin();
  const [query, setQuery] = useState({ page: 1, pageSize: MASTER_PAGE_SIZE, keyword: '' }),
    [editor, setEditor] = useState<{ item: Vehicle | null } | null>(null);
  const { data: vehicles, isLoading: loading, error } = useQuery(vehicleKeys.list(query)),
    update = useUpdateVehicle();
  const lock = useSubmitLock();
  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar>
          <Input.Search
            aria-label={t.plate}
            placeholder={t.plate}
            allowClear
            onSearch={(keyword) => setQuery({ ...query, keyword, page: 1 })}
          />
        </Toolbar>
      </Card>
      {error && <RequestError type="error" error={error} />}
      <ProTable<Vehicle>
        rowKey="id"
        dataSource={vehicles?.items}
        loading={loading}
        search={false}
        options={false}
        toolbar={{
          title: <SectionTitle title={t.vehicles} />,
          actions: admin
            ? [
                <Toolbar key="new">
                  <Button type="primary" onClick={() => setEditor({ item: null })}>
                    {t.newVehicle}
                  </Button>
                </Toolbar>,
              ]
            : [],
        }}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: vehicles?.total,
          pageSizeOptions: MASTER_PAGE_SIZES,
          onChange: (page, pageSize) => setQuery({ ...query, page, pageSize }),
        }}
        columns={[
          { title: t.plate, dataIndex: 'plate' },
          { title: t.driver, dataIndex: 'driver' },
          { title: t.phone, dataIndex: 'phone' },
          { title: t.source, render: (_, row) => t.vehicleSource[row.source] },
          { title: t.useCount, dataIndex: 'useCount' },
          ...(admin
            ? [
                {
                  title: t.edit,
                  key: 'actions',
                  valueType: 'option' as const,
                  render: (_: unknown, row: Vehicle) => (
                    <Space>
                      <Button type="link" onClick={() => setEditor({ item: row })}>
                        {t.edit}
                      </Button>
                      <Popconfirm
                        title={row.active ? t.confirmDisable : t.confirmEnable}
                        okText={lock.text(t.confirm)}
                        okButtonProps={lock.button}
                        onConfirm={() =>
                          lock.run(async () => {
                            try {
                              await update.mutateAsync({ id: row.id, active: !row.active });
                            } catch (error) {
                              notifyError(error);
                            }
                          })
                        }
                      >
                        <Button type="link">{row.active ? t.inactive : t.active}</Button>
                      </Popconfirm>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
      {editor && <VehicleEditor editing={editor.item} onClose={() => setEditor(null)} />}
    </div>
  );
}
