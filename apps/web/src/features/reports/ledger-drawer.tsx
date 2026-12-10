import { Alert, Descriptions, Drawer, Tag } from 'antd';
import { Link } from '@umijs/max';
import { listTime, tonnes, type StockJournalReportRow } from '@wms/contracts';
import { JournalTypeTag } from '../../components/JournalTypeTag';
import { reportInteractionCopy as copy } from './interaction-copy';
import { reportPageCopy } from './report-page-copy';

function unitOf(row: StockJournalReportRow): '件' | '包' {
  return row.inventoryLayer === 'bucket' ? '件' : '包';
}

function quantity(row: StockJournalReportRow, packages: number | null, grams: number | null): string {
  if (packages === null && grams === null) return copy.unknown;
  return `${packages === null ? copy.unknown : packages} ${unitOf(row)} / ${
    grams === null ? copy.unknown : tonnes(grams)
  } 吨`;
}

function deltaText(row: StockJournalReportRow): string {
  const packages = row.packagesDelta > 0 ? `+${row.packagesDelta}` : String(row.packagesDelta);
  const grams = row.gramsDelta > 0 ? `+${tonnes(row.gramsDelta)}` : tonnes(row.gramsDelta);
  return `${packages} ${unitOf(row)} / ${grams} 吨`;
}

function sourceTarget(row: StockJournalReportRow): string | undefined {
  if (!row.documentId) return undefined;
  if (row.type === 'inbound') return `/inbound/${encodeURIComponent(row.documentId)}`;
  if (row.type === 'outbound') return `/outbound/${encodeURIComponent(row.documentId)}`;
  return undefined;
}

/** 库存流水行抽屉：只读展示变动前/本次变动/变动后、来源与依据；不提供任何库存写操作。 */
export function LedgerDrawer({
  row,
  open,
  onClose,
}: {
  row: StockJournalReportRow | null;
  open: boolean;
  onClose: () => void;
}) {
  const target = row ? sourceTarget(row) : undefined;
  return (
    <Drawer
      title={copy.ledgerDrawerTitle}
      open={open}
      onClose={onClose}
      size={560}
      data-testid="journal-drawer"
    >
      {row && (
        <div style={{ display: 'grid', gap: 16 }}>
          <Alert
            type="info"
            showIcon
            title={reportPageCopy.stockLedgerBasis}
            description={row.reasons.length ? row.reasons.join('；') : undefined}
          />
          <Descriptions
            column={1}
            size="small"
            items={[
              { key: 'time', label: copy.ledgerTime, children: listTime(row.createdAt) },
              {
                key: 'type',
                label: copy.ledgerType,
                children: (
                  <span>
                    {row.typeLabel} · {row.directionLabel}
                  </span>
                ),
              },
              { key: 'warehouse', label: copy.ledgerWarehouse, children: row.warehouseName },
              { key: 'layer', label: copy.ledgerLayer, children: row.inventoryLayerLabel },
              { key: 'product', label: copy.ledgerProduct, children: row.productName },
              { key: 'owner', label: copy.ledgerOwner, children: row.ownerName },
              {
                key: 'source',
                label: copy.ledgerSource,
                children: target ? (
                  <Link to={target}>{row.sourceNo || copy.ledgerSourceLinked}</Link>
                ) : (
                  row.sourceNo || copy.ledgerSourceMissing
                ),
              },
              {
                key: 'before',
                label: copy.ledgerBefore,
                children: (
                  <span data-testid="journal-drawer-before">
                    {quantity(row, row.beforePackages, row.beforeGrams)}
                  </span>
                ),
              },
              {
                key: 'delta',
                label: copy.ledgerDelta,
                children: <span data-testid="journal-drawer-delta">{deltaText(row)}</span>,
              },
              {
                key: 'after',
                label: copy.ledgerAfter,
                children: (
                  <span data-testid="journal-drawer-after">
                    {quantity(row, row.afterPackages, row.afterGrams)}
                  </span>
                ),
              },
              { key: 'check', label: copy.ledgerCheck, children: <Tag>{row.checkState}</Tag> },
              {
                key: 'operation',
                label: copy.ledgerOperation,
                children: row.operationType ? <JournalTypeTag type={row.operationType} /> : copy.unknown,
              },
              { key: 'reason', label: copy.ledgerReason, children: row.reason || copy.ledgerReasonMissing },
            ]}
          />
        </div>
      )}
    </Drawer>
  );
}
