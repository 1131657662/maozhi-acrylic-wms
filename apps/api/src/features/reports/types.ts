import type { ReportDetailRow, ReportMonthlyRow, ReportQuery, ReportMeta } from '@wms/contracts';
import type { ReportSnapshot } from './snapshot.ts';
import type { MonthlyDocuments } from './monthly-documents.ts';
export interface Period {
  key: string;
  start: string;
  end: string;
}
export interface LedgerEvent extends ReportDetailRow {
  /** 层内链键：聚合层一条链，桶层每个完整桶键一条链（NULL 安全）。 */
  chainKey: string;
  batchId: string | null;
  productId: string | null;
  piecesDelta: number | null;
  piecesBefore: number | null;
  piecesAfter: number | null;
  partnerCode: string | null;
  /** R1 SR01：流水归属日（出库更正/撤销等非趟确认事件的重述口径回退依据）。 */
  journalEffectiveDate: string | null;
  sequence: number;
  localTime: string | null;
  deleted: boolean;
  historical: boolean;
  family: 'inbound' | 'outbound' | 'manual' | 'count' | 'import' | 'correction' | 'unknown';
  reverse: boolean;
  /** P9：流水货主编码（与 stock 键一致）；用于收发存 groupBy=owner 分组，不进入明细响应。 */
  ownerCode: string;
}
export interface Cell {
  warehouseCode: string;
  warehouseName: string;
  productCode: string;
  productName: string;
  /** P9 收发存：owner 维度投影时每个 (货主,仓库,商品) 单元独立；其他报表不设置。 */
  ownerCode?: string;
  ownerName?: string;
  periods: Map<string, ReportMonthlyRow>;
  /** P3-3b2b-2：按层链独立重放；`periods` 由各链合并得到。 */
  chains: Map<string, CellChain>;
  previous?: LedgerEvent;
  lastHistorical?: LedgerEvent;
  auditTail?: LedgerEvent;
  auditHistoricalTail?: LedgerEvent;
  hasLaterEvents?: boolean;
  firstTime: string | null;
  missingTime: boolean;
  events?: LedgerEvent[];
  snapshotPackages?: number | null;
  snapshotGrams?: number | null;
}
export interface CellChain {
  key: string;
  layer: 'aggregate' | 'bucket';
  periods: Map<string, ReportMonthlyRow>;
  previous?: LedgerEvent;
  lastHistorical?: LedgerEvent;
  auditTail?: LedgerEvent;
  auditHistoricalTail?: LedgerEvent;
  hasLaterEvents?: boolean;
  firstTime: string | null;
  missingTime: boolean;
  /** 当前余额（锚点核对用）：无后续事件时作为截止余额；聚合层取 stock 行，桶层取桶件数。 */
  snapshotPackages?: number | null;
  snapshotGrams?: number | null;
  events: LedgerEvent[];
  boundaries: Map<string, { opening?: string; closing?: string }>;
}
export interface Projection {
  monthlyDocuments: Map<string, MonthlyDocuments>;
  snapshot: ReportSnapshot;
  cells: Map<string, Cell>;
  /** 045 层列是否可用；旧库按聚合层退化。 */
  layered: boolean;
  periods: Period[];
  metadata: ReportMeta;
  monthly: ReportMonthlyRow[];
  digest: string;
  detailTotal: number;
  chronological: boolean;
}
export type ReportReadQuery = Omit<ReportQuery, 'pageSize'> & { pageSize: number };
