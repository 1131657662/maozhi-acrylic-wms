import { Router } from 'express';
import {
  customFieldListQuerySchema,
  customFieldPageSchema,
  idSchema,
  miniappCatalogOwnersQuerySchema,
  miniappCatalogLookupQuerySchema,
  miniappCatalogLookupSchema,
  miniappDocsQuerySchema,
  miniappFieldContextQuerySchema,
  miniappMeSchema,
  miniappStockQuerySchema,
  miniappStockSnapshotQuerySchema,
  miniappWorkHistoryItemSchema,
  miniappWorkHistoryQuerySchema,
  miniappWorkHistorySchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { p51Ready, wechatBindingReady } from '../../db/schema-support.ts';
import { ok, requireAuth, requireChannel } from '../../middleware/http.ts';
import { lookupCatalogBarcode } from '../catalog/query.ts';
import { listCustomFields } from '../custom-fields/read.ts';
import { pendingReviewMap } from '../scan/review.ts';
import { listPublishedCatalogOwners } from './catalog-owners.ts';
import {
  loadMiniappFieldPresentationContext,
  ownerFieldsByObject,
  productFieldsByObject,
  readMiniappInboundDocFields,
  readMiniappOutboundDocFields,
} from './custom-field-projection.ts';
import { listMiniappDocsInbound, listMiniappDocsOutbound } from './docs.ts';
import { readMiniappStock, readMiniappStockSnapshot, readMiniappStockWarehouses } from './stock.ts';

/**
 * P13-WX（D1/D5）：小程序专属只读接口。
 * 仅接受 miniapp 会话；不新建表、不写任何业务数据。
 * 路径挂载在 `/api/v1/miniapp`，与 auth 的 login/bind/unbind 路由并存（未匹配则 next）。
 */
export function miniappReadRouter(db: Database): Router {
  const router = Router();
  const miniappOnly = [requireAuth(db), requireChannel('miniapp', [])] as const;

  // G1：账号、显示名、角色、绑定状态；绝不返回 OpenID、appid/token。
  router.get('/me', ...miniappOnly, async (_req, res) => {
    const session = res.locals.session as { username: string; role: 'admin' | 'operator' };
    const row = await db.get('SELECT display_name AS displayName FROM owner WHERE username=?', [session.username]);
    let miniappBound = false;
    let miniappLastLoginAt: string | null = null;
    if (await wechatBindingReady(db)) {
      const binding = await db.get(
        `SELECT EXISTS(SELECT 1 FROM account_wechat_binding b
            WHERE b.owner_id=? AND b.status='active') AS bound,
          (SELECT MAX(b.last_login_at) FROM account_wechat_binding b
            WHERE b.owner_id=? AND b.status='active') AS lastLoginAt`,
        [session.username, session.username],
      );
      miniappBound = Number(binding?.bound ?? 0) === 1;
      miniappLastLoginAt = binding?.lastLoginAt == null ? null : isoDate(binding.lastLoginAt);
    }
    ok(
      res,
      miniappMeSchema.parse({
        username: session.username,
        displayName: row?.displayName == null ? null : String(row.displayName),
        role: session.role,
        miniappBound,
        miniappLastLoginAt,
      }),
    );
  });

  // G2 / WX6-A02：当前账号自己的 recorded_by 作业项回执（只读、分页；不读 scan_submissions）。
  router.get('/work-history', ...miniappOnly, async (req, res) => {
    const query = miniappWorkHistoryQuerySchema.parse(req.query);
    const session = res.locals.session as { username: string };
    const result = await db.readSnapshot(async (tx) => {
      const p51 = await p51Ready(tx);
      const total = Number(
        (await tx.get('SELECT COUNT(*) AS total FROM outbound_work_items WHERE recorded_by=?', [session.username]))
          ?.total ?? 0,
      );
      const rows = await tx.all(
        `SELECT i.id,i.order_id AS orderId,o.order_no AS orderNo,o.status AS orderStatus,
          o.owner_name_snapshot AS ownerName,o.warehouse_code AS warehouseCode,o.customer_name AS customerName,
          i.session_id AS sessionId,${p51 ? 't.trip_no' : 'NULL'} AS tripNo,s.attempt_no AS attemptNo,
          s.status AS sessionStatus,i.line_id AS lineId,i.line_no AS lineNo,i.product_name AS productName,
          i.product_model AS productModel,i.barcode,i.piece_count AS pieceCount,
          i.unit_weight_grams*i.piece_count AS weightGrams,i.batch_no AS batchNo,NULLIF(i.grade,'') AS grade,
          i.unit_weight_grams AS pieceWeightGrams,i.source,i.entry_method AS entryMethod,i.status,
          NULLIF(i.client_key,'') AS clientKey,i.recorded_at AS recordedAt,i.ended_at AS endedAt
        FROM outbound_work_items i
        JOIN outbound_orders o ON o.id=i.order_id
        JOIN outbound_work_sessions s ON s.id=i.session_id
        ${p51 ? 'LEFT JOIN outbound_trips t ON t.id=s.trip_id' : ''}
        WHERE i.recorded_by=?
        ORDER BY i.recorded_at DESC,i.id DESC
        LIMIT ? OFFSET ?`,
        [session.username, query.pageSize, (query.page - 1) * query.pageSize],
      );
      const reviews = await pendingReviewMap(
        tx,
        'job_item',
        rows.map((row) => String(row.id)),
      );
      const items = rows.map((row) => {
        const review = reviews.get(String(row.id));
        return miniappWorkHistoryItemSchema.parse({
          id: String(row.id),
          orderId: String(row.orderId),
          orderNo: String(row.orderNo),
          orderStatus: String(row.orderStatus),
          ownerName: row.ownerName == null ? null : String(row.ownerName),
          warehouseCode: String(row.warehouseCode),
          customerName: String(row.customerName),
          sessionId: String(row.sessionId),
          tripNo: row.tripNo == null ? null : Number(row.tripNo),
          attemptNo: Number(row.attemptNo),
          sessionStatus: String(row.sessionStatus),
          lineId: String(row.lineId),
          lineNo: Number(row.lineNo),
          productName: String(row.productName),
          productModel: row.productModel == null ? null : String(row.productModel),
          barcode: row.barcode == null ? null : String(row.barcode),
          pieceCount: Number(row.pieceCount),
          weightGrams: Number(row.weightGrams),
          batchNo: row.batchNo == null ? null : String(row.batchNo),
          grade: row.grade == null ? null : String(row.grade),
          pieceWeightGrams: Number(row.pieceWeightGrams),
          source: String(row.source),
          entryMethod: String(row.entryMethod),
          status: String(row.status),
          reviewStatus: review ? 'pending' : null,
          reviewReasons: review ? review.reasons : [],
          recordedAt: isoDate(row.recordedAt),
          endedAt: row.endedAt == null ? null : isoDate(row.endedAt),
          clientKey: row.clientKey == null ? null : String(row.clientKey),
        });
      });
      return miniappWorkHistorySchema.parse({ items, total, page: query.page, pageSize: query.pageSize });
    });
    ok(res, result);
  });

  // G5：当前货主当前发布目录单码只读；最小投影，不含内部 UUID/来源组键/版本/整本目录。
  router.get('/catalog-lookup', ...miniappOnly, async (req, res) => {
    const query = miniappCatalogLookupQuerySchema.parse(req.query);
    const result = await lookupCatalogBarcode(db, query.barcode, query.ownerCode);
    if (!result.found) {
      ok(
        res,
        miniappCatalogLookupSchema.parse({
          found: false,
          barcode: query.barcode,
          ownerCode: query.ownerCode,
          sourceSpec: null,
          weightGrams: null,
          mappingStatus: null,
          productName: null,
          productModel: null,
          productCode: null,
          productExternalCode: null,
          customFields: {},
          customFieldsByObject: {},
          customFieldOrderByObject: { product: [] },
        }),
      );
      return;
    }
    const entry = result.entry;
    const mappingStatus = result.mappingStatus ?? entry.mappingStatus ?? (result.product ? 'mapped' : null);
    const productId = result.product?.id ?? null;
    const context = productId
      ? await db.readSnapshot((tx) =>
          loadMiniappFieldPresentationContext(tx, {
            ownerCodes: [query.ownerCode],
            productIds: [productId],
          }),
        )
      : null;
    const productRecord = productId ? context?.products.get(productId) : undefined;
    const mappedSameOwner = Boolean(
      result.product &&
        productId &&
        mappingStatus === 'mapped' &&
        productRecord?.exists &&
        productRecord.ownerCode === query.ownerCode,
    );
    let customFields: Record<string, string | number | boolean> = {};
    let customFieldsByObject: { owner?: Record<string, string | number | boolean> } = {};
    let customFieldOrderByObject: { product: string[] } = { product: [] };
    if (mappedSameOwner && context && productId) {
      const product = productFieldsByObject(context, query.ownerCode, productId);
      customFields = product.values ?? {};
      customFieldOrderByObject = { product: product.order };
      const owner = ownerFieldsByObject(context, query.ownerCode);
      if (owner) customFieldsByObject = { owner };
    }
    ok(
      res,
      miniappCatalogLookupSchema.parse({
        found: true,
        barcode: query.barcode,
        ownerCode: query.ownerCode,
        sourceSpec: entry.sourceSpec ?? null,
        weightGrams: entry.weightGrams ?? null,
        mappingStatus,
        productName: entry.productName ?? result.product?.name ?? null,
        productModel: entry.productModel ?? result.product?.model ?? null,
        productCode: entry.productCode ?? result.product?.code ?? null,
        productExternalCode: entry.productExternalCode ?? result.product?.externalCode ?? null,
        customFields,
        customFieldsByObject,
        customFieldOrderByObject,
      }),
    );
  });

  // R3 §9.2：只读双层库存（聚合层按包/吨 + 件重实桶层）；两层分列，不相加；仅 miniapp 会话。
  router.get('/stock', ...miniappOnly, async (req, res) => {
    const query = miniappStockQuerySchema.parse(req.query);
    ok(res, await readMiniappStock(db, query));
  });

  // S2FS（§13.7.1/§13.7.2）：库存一致快照——单 DB readSnapshot 内返回完整有界两层行/汇总 + 同快照标签匹配
  // + 规范哈希 snapshotVersion；超上限 complete:false 且不返回任何部分行；仅 miniapp 会话。
  router.get('/stock/snapshot', ...miniappOnly, async (req, res) => {
    const query = miniappStockSnapshotQuerySchema.parse(req.query);
    ok(res, await readMiniappStockSnapshot(db, query));
  });

  // S2：按仓双层只读汇总（mine 仓库概览 / stock 仓库候选）；服务端汇总，两层不相加；仅 miniapp 会话。
  router.get('/stock/warehouses', ...miniappOnly, async (_req, res) => {
    ok(res, await readMiniappStockWarehouses(db));
  });

  // S2：单据只读查询（出库/入库）；综合搜索/筛选/日期/行命中；不改旧 /outbound、/inbound 语义。
  router.get('/docs/outbound', ...miniappOnly, async (req, res) => {
    const query = miniappDocsQuerySchema.parse(req.query);
    ok(res, await listMiniappDocsOutbound(db, query));
  });
  router.get('/docs/inbound', ...miniappOnly, async (req, res) => {
    const query = miniappDocsQuerySchema.parse(req.query);
    ok(res, await listMiniappDocsInbound(db, query));
  });
  router.get('/docs/outbound/:id/fields', ...miniappOnly, async (req, res) => {
    miniappFieldContextQuerySchema.parse(req.query);
    ok(res, await readMiniappOutboundDocFields(db, idSchema.parse(req.params.id)));
  });
  router.get('/docs/inbound/:id/fields', ...miniappOnly, async (req, res) => {
    miniappFieldContextQuerySchema.parse(req.query);
    ok(res, await readMiniappInboundDocFields(db, idSchema.parse(req.params.id)));
  });

  // R3 §9.6：已发布目录的货主候选（只读，含无库存无出库的已发布目录货主）；仅 miniapp 会话。
  router.get('/catalog-owners', ...miniappOnly, async (req, res) => {
    const query = miniappCatalogOwnersQuerySchema.parse(req.query);
    ok(res, await listPublishedCatalogOwners(db, query));
  });

  // Phase 1B R1：小程序只读字段定义列表；复用既有 listCustomFields/查询/响应契约，仅 miniapp 会话可读。
  router.get('/custom-fields', ...miniappOnly, async (req, res) => {
    const query = customFieldListQuerySchema.parse(req.query);
    ok(res, customFieldPageSchema.parse(await listCustomFields(db, query)));
  });

  return router;
}
