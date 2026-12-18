import {
  SCAN_CANDIDATE_PAGE_SIZE,
  SCAN_FRAGMENT_MIN,
  scanCandidatesSchema,
  scanSummarySchema,
  type ScanCandidateQuery,
  type Detail,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { catalogFrom, entryWeightSql, mappedOwnerCatalogFrom, selectedLine } from './catalog.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';

export async function scanCandidates(db: Database, id: string, query: ScanCandidateQuery) {
  return db.readSnapshot(async (tx) => {
    const order = await getOrder(tx, id);
    selectedLine(order, query.productCode, query.lineId);
    const ownerAware = Boolean(order.ownerCode) && (await p53CatalogReady(tx));
    const from = ownerAware ? mappedOwnerCatalogFrom : catalogFrom;
    const head = ownerAware ? 'h.owner_code=?' : 'h.id=1';
    const headArgs = ownerAware ? [String(order.ownerCode)] : [];
    const weight = await entryWeightSql(tx);
    const exact = await tx.get(`SELECT e.barcode ${from} WHERE ${head} AND e.barcode=?`, [
      ...headArgs,
      query.query,
    ]);
    if (!exact && query.query.length < SCAN_FRAGMENT_MIN)
      throw new AppError('SCAN_QUERY_SHORT', `请输入完整条码或至少 ${SCAN_FRAGMENT_MIN} 位片段`, 422);
    const withFacts = `${from} LEFT JOIN scan_facts f ON f.plan_id=? AND f.barcode=e.barcode`;
    const where = `WHERE ${head} AND p.code=? AND ${exact ? 'e.barcode=?' : "e.barcode LIKE ? ESCAPE '!'"}`;
    const args = [
      id,
      ...headArgs,
      query.productCode,
      exact ? query.query : `%${query.query.replace(/[!%_]/g, '!$&')}%`,
    ];
    const total = Number((await tx.get(`SELECT COUNT(*) AS n ${withFacts} ${where}`, args))?.n ?? 0);
    const rows = await tx.all(
      `SELECT e.barcode,e.source_spec,${weight} AS weightGrams,p.code AS mapped_code,f.id,f.revoked_at
      ${withFacts} ${where} ORDER BY e.barcode LIMIT ? OFFSET ?`,
      [...args, SCAN_CANDIDATE_PAGE_SIZE, (query.page - 1) * SCAN_CANDIDATE_PAGE_SIZE],
    );
    return scanCandidatesSchema.parse({
      total,
      page: query.page,
      pageSize: SCAN_CANDIDATE_PAGE_SIZE,
      items: rows.map((r) => ({
        barcode: r.barcode,
        sourceSpec: r.source_spec,
        weightGrams: Number(r.weightGrams),
        status: r.revoked_at ? 'revoked' : r.id ? 'recorded' : 'available',
        attribution: 'catalog',
      })),
    });
  });
}
function totals(lines: Detail['lines'], facts: Detail['facts']) {
  const planned = {
    packages: lines.reduce((s, l) => s + l.plannedPackages, 0),
    weightGrams: lines.reduce((s, l) => s + l.plannedWeightGrams, 0),
  };
  const recorded = { packages: facts.length, weightGrams: facts.reduce((s, f) => s + f.weightGrams, 0) };
  return {
    planned,
    recorded,
    difference: {
      packages: planned.packages - recorded.packages,
      weightGrams: planned.weightGrams - recorded.weightGrams,
    },
  };
}
export async function scanSummary(db: Database, id: string) {
  const order = await getOrder(db, id);
  const validFacts = order.facts.filter((f) => f.reviewStatus !== 'pending');
  const pendingFacts = order.facts.filter((f) => f.reviewStatus === 'pending');
  const products = [...new Set(order.lines.map((l) => l.productCode))].map((productCode) => {
    const lines = order.lines.filter((l) => l.productCode === productCode);
    return {
      productCode,
      productName: lines[0]!.productName,
      ...totals(
        lines,
        validFacts.filter((f) => f.productCode === productCode),
      ),
    };
  });
  return scanSummarySchema.parse({
    ...totals(order.lines, validFacts),
    products,
    pendingReview: {
      packages: pendingFacts.length,
      weightGrams: pendingFacts.reduce((sum, fact) => sum + fact.weightGrams, 0),
    },
  });
}
