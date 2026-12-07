import {
  SCAN_BARCODE_PATTERN,
  scanCandidateCheckResultSchema,
  scanCheckReasonText,
  type ScanCandidateCheckInput,
  type ScanCandidateCheckReason,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { getOrder } from '../outbound/repository.ts';
import { catalogFrom, ownerCatalogFrom, selectedLine } from './catalog.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';

function item(barcode: string, reasonCode: ScanCandidateCheckReason) {
  return {
    barcode,
    acceptable: reasonCode === 'available',
    reasonCode,
    reason: scanCheckReasonText[reasonCode],
  };
}

/**
 * 粘贴候选校验：只读、逐条返回可计入性与原因，语义与逐条 scan-candidates 精确命中一致。
 * 判定顺序与规格一致：请求内重复 → 格式 → 目录/本单商品 → 本单已录 → 可计入。
 */
export async function scanCandidateCheck(db: Database, id: string, input: ScanCandidateCheckInput) {
  return db.readSnapshot(async (tx) => {
    const order = await getOrder(tx, id);
    selectedLine(order, input.productCode);
    const ownerAware = Boolean(order.ownerCode) && (await p53CatalogReady(tx));
    const from = ownerAware ? ownerCatalogFrom : catalogFrom;
    const head = ownerAware ? 'h.owner_code=?' : 'h.id=1';
    const headArgs = ownerAware ? [String(order.ownerCode)] : [];
    const lookup = [...new Set(input.barcodes)].filter((barcode) => SCAN_BARCODE_PATTERN.test(barcode));
    const marks = lookup.map(() => '?').join(',');
    const catalog = new Map<string, string | null>();
    if (lookup.length) {
      const rows = await tx.all(
        `SELECT e.barcode, p.code AS mapped_code ${from} WHERE ${head} AND e.barcode IN (${marks})`,
        [...headArgs, ...lookup],
      );
      for (const row of rows) {
        const barcode = String(row.barcode);
        if (catalog.has(barcode)) continue;
        catalog.set(barcode, row.mapped_code == null ? null : String(row.mapped_code));
      }
    }
    const recorded = new Set<string>();
    if (lookup.length) {
      const rows = await tx.all(
        `SELECT barcode FROM scan_facts WHERE plan_id=? AND barcode IN (${marks})`,
        [id, ...lookup],
      );
      for (const row of rows) recorded.add(String(row.barcode));
    }
    const seen = new Set<string>();
    const items = input.barcodes.map((barcode) => {
      if (seen.has(barcode)) return item(barcode, 'duplicate_in_request');
      seen.add(barcode);
      if (!SCAN_BARCODE_PATTERN.test(barcode)) return item(barcode, 'bad_format');
      if (!catalog.has(barcode)) return item(barcode, 'not_in_order');
      const mapped = catalog.get(barcode);
      if (mapped && mapped !== input.productCode) return item(barcode, 'not_in_order');
      if (recorded.has(barcode)) return item(barcode, 'already_recorded');
      return item(barcode, 'available');
    });
    return scanCandidateCheckResultSchema.parse({ items });
  });
}
