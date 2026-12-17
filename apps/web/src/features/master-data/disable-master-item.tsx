import { Alert, Button, Flex, Modal, Skeleton, Tag, Typography } from 'antd';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  masterReferenceSummarySchema,
  type MasterCatalog,
  type MasterItem,
  type MasterReferenceSummary,
} from '@wms/contracts';
import { request } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { formatTime } from '../../lib/format-time';
import { spacing } from '../../theme/design-tokens';
import { masterCopy as t } from './copy';
import { useUpdateMasterItem } from './use-update-master-item';
import { rowActionLabel } from './list-state';

/**
 * 停用/启用确认（P11）：停用前展示引用摘要（进行中单据 / 商品数 / 库存）。
 * 摘要只读，不替代服务端 422 校验；摘要失败不阻断尝试，也不显示猜测的 0。
 */
export function DisableMasterItemButton({ catalog, item }: { catalog: MasterCatalog; item: MasterItem }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="link"
        size="small"
        aria-label={rowActionLabel(item.active ? t.inactive : t.active, item.name)}
        onClick={() => setOpen(true)}
      >
        {item.active ? t.inactive : t.active}
      </Button>
      <DisableMasterItemDialog catalog={catalog} item={item} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** P23 A 方案：停用/启用从「更多」菜单打开时使用受控弹窗（引用摘要只读，不替代服务端校验）。 */
export function DisableMasterItemDialog({
  catalog,
  item,
  open,
  onClose,
}: {
  catalog: MasterCatalog;
  item: MasterItem;
  open: boolean;
  onClose: () => void;
}) {
  const update = useUpdateMasterItem();
  const references = useQuery({
    queryKey: ['master-references', catalog, item.code],
    queryFn: ({ signal }) =>
      request(`/master/${catalog}/${encodeURIComponent(item.code)}/references`, masterReferenceSummarySchema, {
        signal,
      }),
    enabled: open && item.active,
    retry: false,
  });
  const run = async () => {
    try {
      await update.mutateAsync({ catalog, code: item.code, active: !item.active });
      onClose();
    } catch {
      /* 失败原因留在弹窗内，可继续查看引用。 */
    }
  };
  return (
    <Modal
      open={open}
      title={item.active ? t.disableTitle(item.name) : t.enableTitle(item.name)}
      okText={item.active ? t.disableConfirm : t.enableConfirm}
      cancelText={t.cancel}
      okButtonProps={{ danger: item.active }}
      confirmLoading={update.isPending}
      onOk={() => void run()}
      onCancel={onClose}
      destroyOnHidden
      width={480}
    >
      <Flex vertical gap={spacing[16]}>
        {item.active && (
          <ReferenceSummary
            query={references}
            summary={references.data}
            error={references.error}
            loading={references.isLoading}
          />
        )}
        {update.error && <Alert type="error" showIcon title={errorMessage(update.error)} />}
      </Flex>
    </Modal>
  );
}

function ReferenceSummary({
  query,
  summary,
  error,
  loading,
}: {
  query: { refetch: () => void };
  summary?: MasterReferenceSummary;
  error: unknown;
  loading: boolean;
}) {
  if (loading) return <Skeleton active paragraph={{ rows: 2 }} title={false} />;
  if (error || !summary) {
    return (
      <Flex vertical gap={spacing[8]}>
        <Typography.Text type="secondary">{t.referenceFailed}</Typography.Text>
        <Button size="small" onClick={() => query.refetch()}>
          {t.referenceRetry}
        </Button>
      </Flex>
    );
  }
  const documents = summary.documents;
  return (
    <Flex vertical gap={spacing[8]}>
      <Typography.Text strong>{t.referenceDocuments}</Typography.Text>
      {documents.length ? (
        <Flex wrap gap={spacing[4]}>
          {documents.map((document) => (
            <Tag key={`${document.kind}:${document.documentNo}`}>
              {t.referenceKind[document.kind]} {document.documentNo}
            </Tag>
          ))}
          {summary.truncated && (
            <Typography.Text type="secondary">{t.referenceTruncated(summary.totalDocuments)}</Typography.Text>
          )}
        </Flex>
      ) : (
        <Typography.Text type="secondary">{t.referenceNone}</Typography.Text>
      )}
      {typeof summary.productCount === 'number' && (
        <Typography.Text>{t.referenceProducts(summary.productCount)}</Typography.Text>
      )}
      {summary.stock && (
        <Typography.Text>
          {t.referenceStock(summary.stock.packages, summary.stock.weightTonnes.toFixed(4), summary.stock.pieces)}
        </Typography.Text>
      )}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {t.referenceCheckedAt(formatTime(summary.checkedAt))}
      </Typography.Text>
    </Flex>
  );
}
