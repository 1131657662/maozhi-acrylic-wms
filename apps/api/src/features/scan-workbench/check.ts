import {
  SCAN_BARCODE_PATTERN,
  scanCandidateCheckResultSchema,
  scanCheckReasonText,
  type ScanCandidateCheckInput,
  type ScanCandidateCheckReason,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { getOrder } from '../outbound/repository.ts';
import { catalogFrom, selectedLine } from './catalog.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { lookupOwnerBarcode } from '../scan/catalog-gate.ts';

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
 * P24 判定顺序：请求内重复 → 格式 → 当前货主当前目录（未找到/跨货主/未映射/歧义/目标失效）
 * → 与选中行商品一致 → 本单已录 → 可计入。未映射/歧义/失效/跨货主一律不成功。
 */
export async function scanCandidateCheck(db: Database, id: string, input: ScanCandidateCheckInput) {
  return db.readSnapshot(async (tx) => {
    const order = await getOrder(tx, id);
    selectedLine(order, input.productCode, input.lineId);
    const ownerAware = Boolean(order.ownerCode) && (await p53CatalogReady(tx));
    const head = ownerAware ? 'h.owner_code=?' : 'h.id=1';
    const headArgs = ownerAware ? [String(order.ownerCode)] : [];
    const lookup = [...new Set(input.barcodes)].filter((barcode) => SCAN_BARCODE_PATTERN.test(barcode));
    const marks = lookup.map(() => '?').join(',');
    const catalog = new Map<string, string | null>();
    if (lookup.length) {
      if (ownerAware) {
        for (const barcode of lookup) {
          const result = await lookupOwnerBarcode(tx, String(order.ownerCode), barcode);
          if (!result.found) {
            if (result.otherOwner) catalog.set(barcode, '__other_owner__');
            continue;
          }
          if (result.entry!.state === 'unmapped') catalog.set(barcode, '__unmapped__');
          else if (result.entry!.state === 'ambiguous') catalog.set(barcode, '__ambiguous__');
          else if (result.entry!.state === 'invalid') catalog.set(barcode, '__invalid__');
          else catalog.set(barcode, result.entry!.product!.code);
        }
      } else {
        const rows = await tx.all(
          `SELECT e.barcode, p.code AS mapped_code ${catalogFrom} WHERE ${head} AND e.barcode IN (${marks})`,
          [...headArgs, ...lookup],
        );
        for (const row of rows) {
          const barcode = String(row.barcode);
          if (catalog.has(barcode)) continue;
          catalog.set(barcode, row.mapped_code == null ? '__unmapped__' : String(row.mapped_code));
        }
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
      if (mapped === '__other_owner__') return item(barcode, 'other_owner');
      if (mapped === '__unmapped__') return item(barcode, 'unmapped');
      if (mapped === '__ambiguous__') return item(barcode, 'ambiguous');
      if (mapped === '__invalid__') return item(barcode, 'invalid_target');
      if (mapped && mapped !== input.productCode) return item(barcode, 'not_in_order');
      if (recorded.has(barcode)) return item(barcode, 'already_recorded');
      return item(barcode, 'available');
    });
    return scanCandidateCheckResultSchema.parse({ items });
  });
}
