import type { Database } from '../../db/mysql.ts';
import { outboundListMetadata } from './list-metadata.ts';
import { z } from 'zod';
import type { Detail, ListQuery } from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';
import { assembleOrders } from './assemble.ts';
import { correctionSummary } from '../corrections/summary.ts';
import { headerSql, lineSql, factSql, headerSchema, rawLineSchema, rawFactSchema } from './rows.ts';
import { p51Ready, p52Ready } from '../../db/schema-support.ts';
import { readClosureEvidence } from './line-closure-store.ts';
import { pendingReviewMap } from '../scan/review.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import {
  outboundTaskStateSql,
  readOutboundCounts,
  readOutboundTaskStates,
  readOutboundVehicleCounts,
} from './list-facets.ts';

async function assemble(db: Database, headers: z.infer<typeof headerSchema>[]): Promise<Detail[]> {
  if (!headers.length) return [];
  const ids = headers.map((row) => row.id);
  const slots = ids.map(() => '?').join(',');
  const lines = z
    .array(rawLineSchema)
    .parse(
      await db.all(`${lineSql} WHERE order_id IN (${slots}) AND source_del_flag=0 ORDER BY line_position,id`, ids),
    );
  const facts = z
    .array(rawFactSchema)
    .parse(await db.all(`${factSql} WHERE plan_id IN (${slots}) AND revoked_at IS NULL ORDER BY id`, ids));
  const contexts = z.array(z.object({ factId: z.string(), lineId: z.string() })).parse(
    await db.all(
      `SELECT c.fact_id AS factId,c.outbound_line_id AS lineId FROM scan_fact_context c
      JOIN scan_facts f ON f.id=c.fact_id WHERE f.plan_id IN (${slots})`,
      ids,
    ),
  );
  const reviews = await pendingReviewMap(
    db,
    'scan_fact',
    facts.map((fact) => fact.id),
  );
  let lineMeta:
    | Map<
        string,
        { origin: 'plan' | 'added'; closureId: string | null; cancelledPackages: number; cancelledWeightGrams: number }
      >
    | undefined;
  if (await p51Ready(db)) {
    const metaRows = await db.all(
      `SELECT l.id,l.origin,c.id AS closureId,c.cancelled_packages AS cancelledPackages,
        c.cancelled_weight_grams AS cancelledWeightGrams
       FROM outbound_lines l LEFT JOIN outbound_line_closures c ON c.line_id=l.id
       WHERE l.order_id IN (${slots}) AND l.source_del_flag=0`,
      ids,
    );
    lineMeta = new Map(
      metaRows.map((row) => [
        String(row.id),
        {
          origin: String(row.origin) === 'added' ? 'added' : 'plan',
          closureId: row.closureId == null ? null : String(row.closureId),
          cancelledPackages: Number(row.cancelledPackages ?? 0),
          cancelledWeightGrams: Number(row.cancelledWeightGrams ?? 0),
        },
      ]),
    );
  }
  return assembleOrders(headers, {
    lines,
    facts,
    products: new Map(contexts.map((row) => [row.factId, row.lineId])),
    lineMeta,
    reviews,
  });
}
export async function getOrder(db: Database, id: string): Promise<Detail> {
  return db.transaction(async (tx) => {
    const tripDatesReady = await p52Ready(tx);
    const row = await tx.get(`${headerSql(tripDatesReady)} WHERE id=? AND source_del_flag=0`, [id]);
    if (!row) throw new AppError('NOT_FOUND', '出库计划不存在', 404);
    const detail = (await assemble(tx, [headerSchema.parse(row)]))[0];
    if (!detail) throw new AppError('NOT_FOUND', '出库计划不存在', 404);
    const source = await tx.get('SELECT source_id FROM outbound_orders WHERE id=?', [id]);
    const corrections = await correctionSummary(tx, {
      kind: 'outbound',
      id,
      eligible:
        source?.source_id === null && ['confirmed', 'partially_shipped', 'short_closed'].includes(detail.status),
      lines: detail.lines.map((l) => ({
        id: l.id,
        productCode: l.productCode,
        productName: l.productName,
        packages: l.actualPackages,
        weightGrams: l.actualWeightGrams,
        measureMode: l.measureMode,
      })),
    });
    const closureEvidence = await readClosureEvidence(tx, id);
    const lines = detail.lines.map((line) => {
      const effective = corrections.lines.find((item) => item.originalLineId === line.id)?.effective;
      const actualPackages = effective?.packages ?? line.actualPackages;
      const actualWeightGrams = effective?.weightGrams ?? line.actualWeightGrams;
      return {
        ...line,
        closure: closureEvidence.get(line.id) ?? null,
        remainingPackages: Math.max(0, line.plannedPackages - actualPackages - line.cancelledPackages),
        remainingWeightGrams: Math.max(0, line.plannedWeightGrams - actualWeightGrams - line.cancelledWeightGrams),
      };
    });
    return {
      ...detail,
      corrections,
      lines,
      remainingPackages: lines.reduce((sum, line) => sum + line.remainingPackages, 0),
      remainingWeightGrams: lines.reduce((sum, line) => sum + line.remainingWeightGrams, 0),
    };
  });
}
export async function getWebOrder(db: Database, id: string) {
  return db.readSnapshot(async (tx) => {
    const order = await getOrder(tx, id);
    const meta = await tx.get(`SELECT ${outboundListMetadata} FROM outbound_orders o WHERE o.id=?`, [id]);
    return { ...order, createdBy: meta?.createdBy ?? null, historyReadOnly: Number(meta?.historyReadOnly) === 1 };
  });
}
export interface ListOrdersOptions {
  /** 仅 miniapp 分支使用：search 非空时与既有固定表头搜索 OR 的自定义字段谓词（旧调用不传 -> 行为逐字不变）。 */
  extendSearch?: (tx: Database) => Promise<{ sql: string; values: (string | number)[] } | null>;
  /** 仅 miniapp 分支使用：同事务页数据组装完成后计算命中字段（旧调用不传 -> 不执行）。 */
  afterPage?: (tx: Database, items: Detail[]) => Promise<void>;
}

export async function listOrders(db: Database, query: ListQuery, options: ListOrdersOptions = {}) {
  return db.transaction(async (tx) => {
    const tripDatesReady = await p52Ready(tx);
    // F-09：与 Web 列表同口径校验显式货主筛选；未知货主编码 422 OWNER_NOT_FOUND（不静默返回空）。
    const owners = await resolveOwnerScope(tx, query.owner);
    const predicates = ['source_del_flag=0', "order_no LIKE ? ESCAPE '!'"];
    const escapeLike = (value: string) => value.replace(/[!%_]/g, '!$&');
    const params: (string | number)[] = [escapeLike(query.keyword) + '%'];
    if (query.status) {
      predicates.push('status=?');
      params.push(query.status);
    }
    // P13-WX R5 §11.3：小程序单框综合搜索（单号/车号/收货方名称+编码/货主名称包含 OR），与 keyword/其他筛选 AND。
    if (query.search) {
      const contains = `%${escapeLike(query.search)}%`;
      const fixedSql =
        '(order_no LIKE ? ESCAPE \'!\' OR vehicle_no LIKE ? ESCAPE \'!\' OR customer_name LIKE ? ESCAPE \'!\' OR customer_code LIKE ? ESCAPE \'!\' OR owner_name_snapshot LIKE ? ESCAPE \'!\')';
      const fixedValues = [contains, contains, contains, contains, contains];
      const extra = options.extendSearch ? await options.extendSearch(tx) : null;
      if (extra?.sql) {
        predicates.push(`(${fixedSql} OR (${extra.sql}))`);
        params.push(...fixedValues, ...extra.values);
      } else {
        predicates.push(fixedSql);
        params.push(...fixedValues);
      }
    }
    // P13-WX：加性组合筛选，命名/匹配口径沿用 Web 列表（vehicle/customer/warehouse 包含匹配，owner 精确 IN）。
    if (query.vehicle) {
      predicates.push("vehicle_no LIKE ? ESCAPE '!'");
      params.push(`%${escapeLike(query.vehicle)}%`);
    }
    if (query.customer) {
      predicates.push("(customer_code LIKE ? ESCAPE '!' OR customer_name LIKE ? ESCAPE '!')");
      params.push(`%${escapeLike(query.customer)}%`, `%${escapeLike(query.customer)}%`);
    }
    if (query.warehouse) {
      predicates.push("(warehouse_code LIKE ? ESCAPE '!' OR warehouse_name_snapshot LIKE ? ESCAPE '!')");
      params.push(`%${escapeLike(query.warehouse)}%`, `%${escapeLike(query.warehouse)}%`);
    }
    if (owners?.length) {
      predicates.push(`owner_code IN (${owners.map(() => '?').join(',')})`);
      params.push(...owners);
    }
    // counts 使用“除 taskState 外的全部筛选”；列表行与 sameVehicleCount 再加上当前 taskState。
    const whereOther = predicates.join(' AND ');
    const listPredicates = [...predicates];
    const listParams = [...params];
    if (query.taskState !== 'all') {
      listPredicates.push(`${outboundTaskStateSql}=?`);
      listParams.push(query.taskState);
    }
    const where = listPredicates.join(' AND ');
    const total = Number(
      (await tx.get(`SELECT COUNT(*) AS total FROM outbound_orders WHERE ${where}`, listParams))?.total ?? 0,
    );
    const rows = await tx.all(`${headerSql(tripDatesReady)} WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`, [
      ...listParams,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    const items = await assemble(tx, z.array(headerSchema).parse(rows));
    if (options.afterPage) await options.afterPage(tx, items);
    if (query.withFacets !== '1') {
      // 未显式请求 facets：响应键、排序与分页保持与原调用完全一致（不新增 taskState/sameVehicleCount/counts）。
      return { items, total, page: query.page, pageSize: query.pageSize };
    }
    const counts = await readOutboundCounts(tx, whereOther, params);
    const taskStates = await readOutboundTaskStates(
      tx,
      items.map((item) => item.id),
    );
    const vehicleCounts = await readOutboundVehicleCounts(tx, where, listParams);
    return {
      items: items.map((item) => {
        const vehicleKey = String(item.vehicleNo ?? '').trim();
        return {
          ...item,
          taskState: taskStates.get(item.id) ?? 'other',
          // 空车号按 R4 既有分组/显示规则以单隔离，不把不同空车误并。
          sameVehicleCount: vehicleKey === '' ? 1 : (vehicleCounts.get(vehicleKey) ?? 1),
        };
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
      counts,
    };
  });
}
