import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Collapse, Input, Pagination, Space, Table, Tag, Typography } from 'antd';
import { HistoryOutlined } from '@ant-design/icons';
import {
  catalogCopyResultSchema,
  listTime,
  type CatalogCopyResult,
  type CatalogSearchResult,
  type CatalogVersion,
} from '@wms/contracts';
import { request } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { BarcodeTraceDrawer } from './barcode-trace-drawer';
import { catalogKeys, catalogVersionSourcePath, copyLegacyPath } from './keys';
import { invalidateCatalogQueries } from './p24-command';
import { catalogVersionLabel, formatCatalogWeight } from './query-display';

type EntryRow = CatalogSearchResult['items'][number];

/**
 * 旧全局目录（056 legacy）：只读回放 + 复制为当前货主候选。
 * 不归属任何货主、不参与新作业查码；复制只逐条复制原条目并保留原文件/哈希。
 */
export function CatalogLegacyPanel({
  ownerCode,
  ownerName,
  onCopied,
  copyAllowed = true,
  copyBlockedReason,
}: {
  ownerCode?: string;
  ownerName?: string;
  onCopied: (version: CatalogVersion, result: CatalogCopyResult) => void;
  copyAllowed?: boolean;
  copyBlockedReason?: string | null;
}) {
  const admin = useIsAdmin();
  const overview = useQuery(catalogKeys.legacyOverview);
  const [page, setPage] = useState(1);
  const versions = useQuery(catalogKeys.legacyVersions(page));
  const [selected, setSelected] = useState<CatalogVersion | null>(null);
  const [entriesAfter, setEntriesAfter] = useState('');
  const [trace, setTrace] = useState<string | null>(null);
  const traceTrigger = useRef<HTMLElement | null>(null);
  const [barcodeDraft, setBarcodeDraft] = useState('');
  const copy = useLegacyCopy();
  const entries = useQuery({
    ...catalogKeys.legacyEntries(selected?.versionId ?? 0, entriesAfter),
    enabled: Boolean(selected),
  });
  return (
    <section data-testid="catalog-section-legacy">
      <Collapse
        items={[
          {
            key: 'legacy',
            label: (
              <Space wrap>
                <HistoryOutlined />
                <strong>历史全局目录（只读）</strong>
                <Tag>未归属任何货主</Tag>
                <Typography.Text type="secondary">不用于新作业查码，可复制为当前货主候选</Typography.Text>
              </Space>
            ),
            children: (
              <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
                {ownerCode && copyBlockedReason && (
                  <Alert
                    type="warning"
                    showIcon
                    title="当前不能复制为货主候选"
                    description={copyBlockedReason}
                  />
                )}
                <Alert
                  type="info"
                  showIcon
                  title="旧全局目录已冻结"
                  description="旧版本、原文件与扫描事实保留；发布任何货主目录都不会移动旧全局当前版。旧全局商品归属仅历史保留，不作当前商品归属、不用于新上传或当前查码；当前商品归属按货主规则确认的来源商品组显式对应，不按条码前缀推断商品。复制不会重新解析、不会改原码，也不继承旧归属、不自动重映射，复制后仍需发布。"
                />
                {overview.error && <RequestError error={overview.error} />}
                {overview.data && (
                  <Space wrap>
                    <StatusTag
                      status={overview.data.current ? `当前冻结版 ${catalogVersionLabel(overview.data.current)}` : '无冻结版'}
                      type="processing"
                    />
                    <span>版本 {overview.data.versionCount} 个</span>
                    <span>条目 {overview.data.entryCount} 条</span>
                  </Space>
                )}
                {versions.error && <RequestError error={versions.error} />}
                <Table<CatalogVersion>
                  rowKey="versionId"
                  size="small"
                  loading={versions.isLoading}
                  dataSource={versions.data?.items ?? []}
                  pagination={false}
                  locale={{ emptyText: <EmptyState description="没有旧全局目录版本" /> }}
                  columns={[
                    { title: '版本', render: (_, row) => catalogVersionLabel(row) },
                    { title: '条目', render: (_, row) => `${row.entryCount} 条 / ${row.specCount} 种` },
                    { title: '发布时间', render: (_, row) => (row.publishedAt ? listTime(row.publishedAt) : '尚未发布') },
                    {
                      title: '原文件',
                      render: (_, row) => (
                        <a href={catalogVersionSourcePath(row.versionId, true)}>下载原文件</a>
                      ),
                    },
                    {
                      title: '操作',
                      render: (_, row) => (
                        <Space wrap>
                          <Button
                            aria-label={`查看 ${catalogVersionLabel(row)} 条目`}
                            onClick={() => {
                              setEntriesAfter('');
                              setSelected(row);
                            }}
                          >
                            查看条目
                          </Button>
                          {admin && (
                            <Button
                              type="primary"
                              disabled={!ownerCode || !copyAllowed || copy.isPending}
                              title={!ownerCode ? '请先选择货主' : copyBlockedReason ?? undefined}
                              onClick={() =>
                                copy.mutate(
                                  { versionId: row.versionId, ownerCode: ownerCode! },
                                  { onSuccess: (result) => onCopied(result.version, result) },
                                )
                              }
                              loading={copy.isPending && copy.variables?.versionId === row.versionId}
                            >
                              复制到{ownerName ? `「${ownerName}」` : '当前货主'}
                            </Button>
                          )}
                        </Space>
                      ),
                    },
                  ]}
                />
                {versions.data && versions.data.total > 20 && (
                  <Pagination current={page} pageSize={20} total={versions.data.total} onChange={setPage} />
                )}
                {copy.error && <RequestError error={copy.error} />}
                {selected && (
                  <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
                    <Space wrap>
                      <strong>{catalogVersionLabel(selected)} 条目</strong>
                      <Button onClick={() => setSelected(null)}>收起条目</Button>
                    </Space>
                    {entries.error && <RequestError error={entries.error} />}
                    <Table<EntryRow>
                      rowKey="barcode"
                      size="small"
                      loading={entries.isLoading}
                      dataSource={entries.data?.items ?? []}
                      pagination={false}
                      scroll={{ x: 640 }}
                      columns={[
                        { title: '条码（完整码）', dataIndex: 'barcode' },
                        { title: '规格', dataIndex: 'sourceSpec', render: (spec: string | null) => spec ?? '未填写规格' },
                        { title: '参考重量', dataIndex: 'weightGrams', align: 'right', render: formatCatalogWeight },
                      ]}
                    />
                    {entries.data?.nextBarcode && (
                      <Button onClick={() => setEntriesAfter(entries.data.nextBarcode!)}>下一页条目</Button>
                    )}
                  </Space>
                )}
                <Space wrap>
                  <Input.Search
                    aria-label="旧全局目录查条码轨迹"
                    placeholder="输入完整条码查旧全局轨迹"
                    allowClear
                    value={barcodeDraft}
                    onChange={(event) => setBarcodeDraft(event.target.value)}
                    onSearch={(value) => {
                      traceTrigger.current =
                        document.activeElement instanceof HTMLElement ? document.activeElement : null;
                      setTrace(value.trim() || null);
                    }}
                    style={{ width: 320 }}
                  />
                </Space>
                <BarcodeTraceDrawer
                  barcode={trace}
                  onClose={() => setTrace(null)}
                  returnFocusTo={traceTrigger.current}
                />
              </Space>
            ),
          },
        ]}
      />
    </section>
  );
}

function useLegacyCopy() {
  const client = useQueryClient();
  const pending = useRef<{ key: string; body: string } | null>(null);
  return useMutation({
    mutationFn: async ({ versionId, ownerCode }: { versionId: number; ownerCode: string }) => {
      const body = JSON.stringify({ ownerCode });
      if (!pending.current || pending.current.body !== body)
        pending.current = { body, key: crypto.randomUUID() };
      return request(copyLegacyPath(versionId), catalogCopyResultSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': pending.current.key },
        body,
      });
    },
    onSuccess: () => {
      pending.current = null;
      return invalidateCatalogQueries(client);
    },
  });
}
