import type { Database } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { pendingReviewMap, reviewReasonText } from './review.ts';

/**
 * 扫码事实上下文回放：原样返回当时目录版本/重量/归属，只把“当前目录”作为差异提示。
 * P5-3：owner 版本对比该货主当前版；旧全局版本对比旧全局当前版（legacy head）。
 */
export async function factContexts(db: Database, planId: string, after: string) {
  const ownerAware = await p53CatalogReady(db);
  const activeExpression = ownerAware
    ? `COALESCE(oh.active_version_id,CASE WHEN cv.is_legacy=1 THEN lh.active_version_id END)`
    : 'h.active_version_id';
  const source = ownerAware
    ? `LEFT JOIN catalog_versions cv ON cv.version_id=c.catalog_version_id
      LEFT JOIN catalog_owner_heads oh ON oh.owner_code=cv.owner_code
      LEFT JOIN catalog_legacy_head lh ON lh.id=1`
    : 'LEFT JOIN catalog_head h ON h.id=1';
  const rows = await db.all(
    `SELECT c.*,${activeExpression} AS active_version_id,e.weight_tonnes AS current_weight,e.source_spec AS current_spec
    FROM scan_fact_context c JOIN scan_facts f ON f.id=c.fact_id
    ${source}
    LEFT JOIN catalog_entries e ON e.version_id=${activeExpression} AND e.barcode=c.barcode
    WHERE f.plan_id=? AND f.id>? ORDER BY f.id LIMIT 51`,
    [planId, after],
  );
  const reviewMap = await pendingReviewMap(
    db,
    'scan_fact',
    rows.slice(0, 50).map((row) => String(row.fact_id)),
  );
  const items = rows.slice(0, 50).map((r) => {
    const weightGrams = decimalToGrams(r.weight_tonnes),
      version = Number(r.catalog_version_id),
      active = Number(r.active_version_id);
    let notice: string | null = null;
    if (active !== version)
      notice =
        r.current_weight === null
          ? '当前目录已移除，历史版本事实已接收'
          : `该包基于 v${version}，当前目录 v${active}，重量 ${weightGrams / 1000}→${decimalToGrams(r.current_weight) / 1000}kg；已按 ${weightGrams / 1000}kg 接收`;
    const review = reviewMap.get(String(r.fact_id));
    if (review)
      notice =
        [
          notice,
          review.note ?? review.reasons.map((reason) => reviewReasonText[reason] ?? reason).join('、'),
        ]
          .filter(Boolean)
          .join('；') || null;
    return {
      factId: String(r.fact_id),
      outboundLineId: String(r.outbound_line_id),
      productCode: String(r.erp_product_code),
      catalogVersion: version,
      sourceSpec: r.source_spec === null ? null : String(r.source_spec),
      weightGrams,
      notice,
      ...(review
        ? { reviewStatus: 'pending' as const, reviewReasons: review.reasons }
        : {}),
    };
  });
  return { items, nextFactId: rows.length > 50 ? items.at(-1)!.factId : null };
}
