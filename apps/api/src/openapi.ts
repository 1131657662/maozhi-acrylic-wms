import { z } from 'zod';
import { stockMovementOperations } from './features/stock/movement-openapi.ts';
import { stockAsOfOperations } from './features/stock/as-of-openapi.ts';
import { stockBucketOperations } from './features/stock/bucket-openapi.ts';
import { bucketSwitchOperations } from './features/stock/bucket-switch/openapi.ts';
import { accountingPeriodOperations } from './features/accounting-periods/openapi.ts';
import { statementOperations } from './features/statements/openapi.ts';
import { masterOperations } from './features/master-data/openapi.ts';
import { shareSchemas, type OpenApiPaths } from './openapi-schemas.ts';
import { webListOperations } from './features/web-lists/openapi.ts';
import { webExportOperations } from './features/web-exports/openapi.ts';
import { lifecycleOperations } from './features/document-lifecycle/openapi.ts';
import { correctionOperations } from './features/corrections/openapi.ts';
import { dateCorrectionOperations } from './features/date-corrections/openapi.ts';
import { stocktakeOperations } from './features/stocktake/openapi.ts';
import { cycleCountOperations } from './features/cycle-count/openapi.ts';
import { exceptionPackageOperations } from './features/exception-packages/openapi.ts';
import { roughLocationOperations } from './features/stock/rough-location/openapi.ts';
import { reportOperations } from './features/reports/openapi.ts';
import { catalogOperations } from './features/catalog/openapi.ts';
import { handoffOperations } from './features/handoff/openapi.ts';
import { listPreferencesOperations } from './features/list-preferences/openapi.ts';
import { auditOperations } from './features/audit/openapi.ts';
import { scanWorkbenchOperations } from './features/scan-workbench/openapi.ts';
import { workListOperations } from './features/work-list/openapi.ts';
import { miniappReadOperations } from './features/miniapp/openapi.ts';
import { shipmentOperations } from './features/shipments/openapi.ts';
import { tripOperations } from './features/trips/openapi.ts';
import { outboundChangeOperations } from './features/outbound/change-openapi.ts';
import { auditObjectNames } from '@wms/contracts';
import { exportKindSchema } from '@wms/contracts';
import { confirmInboundSchema, stockAdjustmentSchema, stockAdjustmentResultSchema } from '@wms/contracts';
import {
  loginSchema,
  loginResultSchema,
  sessionSchema,
  listSchema,
  miniappOutboundListSchema,
  listQuerySchema,
  detailSchema,
  webOutboundDetailSchema,
  scanRequestSchema,
  revisionSchema,
  shipmentInputSchema,
  outboundPrefillSchema,
  catalogSchema,
  stockSchema,
  auditSchema,
  masterCatalogSchema,
  createInboundSchema,
  inboundListQuerySchema,
  inboundListSchema,
  inboundReceiptSchema,
  createOutboundPlanSchema,
  editOutboundPlanSchema,
  documentKindSchema,
  numberingRulesSchema,
  numberingRuleSchema,
  numberingUpdateSchema,
  journalSchema,
  journalQuerySchema,
  sourceStockSchema,
  stockSourceQuerySchema,
  sourceJournalSchema,
  sourceJournalQuerySchema,
} from '@wms/contracts';

export interface OperationResponseVariant {
  channels: ReadonlyArray<'web' | 'pda' | 'miniapp'>;
  response: z.ZodType;
}

export interface Operation {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  summary: string;
  response: z.ZodType;
  errorData?: z.ZodType;
  body?: z.ZodType;
  query?: z.ZodType;
  rawBody?: boolean;
  channel?: 'web' | 'pda' | 'miniapp' | 'any' | 'web-pda' | 'web-miniapp';
  idempotent?: boolean;
  responseMedia?: string | string[];
  successStatus?: number;
  safeEnvelope?: boolean;
  responseVariants?: ReadonlyArray<OperationResponseVariant>;
}
import { dashboardOperations } from './features/workbench/openapi.ts';
import { analysisOperations } from './features/analysis/openapi.ts';
import { maintenanceOperations } from './features/maintenance/openapi.ts';
import { identityOperations } from './features/auth/openapi.ts';
import { messageOperations } from './features/notifications/openapi.ts';
import { printOperations } from './features/print/openapi.ts';
import { billingOperations } from './features/billing/openapi.ts';
export const operations: Operation[] = [
  ...messageOperations,
  ...identityOperations,
  ...maintenanceOperations,
  ...dashboardOperations,
  ...analysisOperations,
  ...stockMovementOperations,
  ...stockAsOfOperations,
  ...stockBucketOperations,
  ...bucketSwitchOperations,
  ...accountingPeriodOperations,
  ...statementOperations,
  ...printOperations,
  ...billingOperations,
  ...shipmentOperations,
  ...scanWorkbenchOperations,
  ...workListOperations,
  ...miniappReadOperations,
  {
    method: 'post',
    path: '/outbound/{id}/scan-reopen',
    summary: '重新扫码：仅未发货的计划中单据',
    body: revisionSchema,
    response: detailSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/outbound/{id}/prefill',
    summary: '按商品汇总扫码并按计划行序分配；仅预填不扣库存',
    response: outboundPrefillSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/outbound/{id}/scan-records.xlsx',
    summary: '完整生成本单扫码清单；含合计，上限十万条',
    response: z.string(),
    responseMedia: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    channel: 'web',
  },
  ...auditOperations,
  ...listPreferencesOperations,
  ...masterOperations,
  ...correctionOperations,
  ...dateCorrectionOperations,
  ...reportOperations,
  ...stocktakeOperations,
  ...cycleCountOperations,
  ...exceptionPackageOperations,
  ...roughLocationOperations,
  ...lifecycleOperations,
  ...webListOperations,
  ...webExportOperations,
  ...catalogOperations,
  ...handoffOperations,
  ...tripOperations,
  ...outboundChangeOperations,
  {
    method: 'post',
    path: '/inbound/{id}/confirm',
    summary: '明确确认待确认入库单；库存、流水、审计和幂等结果同事务',
    body: confirmInboundSchema,
    response: inboundReceiptSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/stock/adjustments',
    summary: '有资格商品库存调整；原因必填，校验当前值，原子记账',
    body: stockAdjustmentSchema,
    response: stockAdjustmentResultSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/stock/by-source',
    summary: '单一商品来源库存与小计；source或scope=inventory二选一，无跨源合计；未归属不小计',
    query: stockSourceQuerySchema,
    response: sourceStockSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/stock/by-source/journal',
    summary: '单一商品来源最近流水；source或scope=inventory二选一，不提供合计',
    query: sourceJournalQuerySchema,
    response: sourceJournalSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/document-numbering',
    summary: 'RK/CK/GZ 编号规则与非占号预览（北京时间）；3 类只读，GZ 只预览不发号',
    response: numberingRulesSchema,
    channel: 'web',
  },
  {
    method: 'put',
    path: '/document-numbering/{kind}',
    summary: '已停用的写入口：固定 3 位，只读；任何修改返回 422 NUMBERING_READ_ONLY',
    body: numberingUpdateSchema,
    response: numberingRuleSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/stock/journal',
    summary: '最近库存流水；保留原始类型，排除软删',
    query: journalQuerySchema,
    response: journalSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/health',
    summary: '本地合成环境健康检查',
    response: z.object({ status: z.literal('ok'), mode: z.literal('local-synthetic') }),
  },
  {
    method: 'post',
    path: '/auth/login',
    summary: '单用户登录；web 使用 HttpOnly Cookie，其他端返回 Bearer',
    body: loginSchema,
    response: loginResultSchema,
  },
  { method: 'get', path: '/auth/me', summary: '当前会话', response: sessionSchema, channel: 'any' },
  { method: 'post', path: '/auth/logout', summary: '撤销当前会话', response: z.null(), channel: 'any' },
  {
    method: 'get',
    path: '/outbound',
    summary:
      '出库列表；keyword 保持单号前缀兼容，加性 search 对单号/车号/收货方名称或编码/货主名称包含 OR 匹配，taskState（all/pending/working/confirmed）按当前活动趟作业项分类并与车号/收货方/货主/仓库/业务 status 组合；withFacets=1 时只读返回完整服务端 counts（应用其他筛选、排除 taskState、不含分页）及每条 taskState/sameVehicleCount（当前全部筛选、不含分页；空车号以单隔离）；服务端分页',
    query: listQuerySchema,
    response: listSchema,
    channel: 'any',
    responseVariants: [
      { channels: ['web', 'pda'], response: listSchema },
      { channels: ['miniapp'], response: miniappOutboundListSchema },
    ],
  },
  {
    method: 'post',
    path: '/outbound',
    summary: '创建待扫码出库计划；不预占库存',
    body: createOutboundPlanSchema,
    response: detailSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'patch',
    path: '/outbound/{id}',
    summary: '本地 open 计划仅修改车号/备注；保留明细行 ID，已下发或已扫码同样禁止改明细',
    body: editOutboundPlanSchema,
    response: detailSchema,
    channel: 'web',
    idempotent: true,
  },
  { method: 'get', path: '/outbound/{id}', summary: '出库详情与逐包实重（Web 含建单人与历史标识）', response: webOutboundDetailSchema.partial({ historyReadOnly: true, createdBy: true }), channel: 'any' },
  {
    method: 'post',
    path: '/outbound/{id}/confirm',
    summary: 'shipments 的兼容别名；本次实发扣库，发满自动结单，未发满为部分发货',
    body: shipmentInputSchema,
    response: detailSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/inbound',
    summary: '入库记录分页查询',
    query: inboundListQuerySchema,
    response: inboundListSchema,
    channel: 'web-miniapp',
  },
  {
    method: 'get',
    path: '/inbound/{id}',
    summary: '入库单详情及商品总重量',
    response: inboundReceiptSchema,
    channel: 'web-miniapp',
  },
  {
    method: 'post',
    path: '/inbound',
    summary: '创建待确认入库单；包数、总吨数独立记录，不增加库存',
    body: createInboundSchema,
    response: inboundReceiptSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/scan/plans',
    summary: 'PDA 计划列表',
    query: listQuerySchema,
    response: listSchema,
    channel: 'any',
  },
  { method: 'get', path: '/scan/plans/{id}', summary: '扫码计划及事实摘要', response: detailSchema, channel: 'any' },
  {
    method: 'get',
    path: '/scan/catalog',
    summary: '只读 v1 兼容目录；PDA 旧协议访问计入发布门禁',
    response: catalogSchema,
    channel: 'any',
  },
  {
    method: 'post',
    path: '/scan/plans/{id}/facts',
    summary: '记录不可变扫码事实；同 UUID 同正文重试幂等',
    body: scanRequestSchema,
    response: detailSchema,
    channel: 'pda',
  },
  {
    method: 'post',
    path: '/scan/plans/{id}/submit',
    summary: '结束扫码；校验 revision/digest；不比较计划、不改单据状态、不扣库存',
    body: revisionSchema,
    response: detailSchema,
    channel: 'pda',
    idempotent: true,
  },
  { method: 'get', path: '/stock', summary: '只读库存（包数、整数克）', response: stockSchema, channel: 'any' },
  {
    method: 'get',
    path: '/audit',
    summary: '近 7 天最近 100 条安全操作记录（含失败尝试）',
    response: auditSchema,
    channel: 'web',
    safeEnvelope: true,
  },
];
function parameters(operation: Operation): object[] {
  const result: object[] = [];
  if (operation.path.includes('{product}'))
    result.push({
      in: 'path',
      name: 'product',
      required: true,
      schema: { type: 'string', minLength: 1, maxLength: 80 },
    });
  if (operation.path.includes('{versionId}'))
    result.push({ in: 'path', name: 'versionId', required: true, schema: { type: 'integer', minimum: 1 } });
  if (operation.path.includes('{kind}'))
    result.push({
      in: 'path',
      name: 'kind',
      required: true,
      schema: z.toJSONSchema(
        operation.path.includes('/audit/objects/')
          ? z.enum(Object.keys(auditObjectNames))
          : operation.path.startsWith('/me/list-preferences/')
            ? exportKindSchema
            : documentKindSchema,
      ),
    });
  if (operation.path.includes('{period}'))
    result.push({
      in: 'path',
      name: 'period',
      required: true,
      schema: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', example: '2026-11' },
    });
  if (operation.path.includes('{id}'))
    result.push({ in: 'path', name: 'id', required: true, schema: { type: 'string' } });
  if (operation.path.includes('{tripId}'))
    result.push({
      in: 'path',
      name: 'tripId',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    });
  if (operation.path.includes('{targetId}'))
    result.push({ in: 'path', name: 'targetId', required: true, schema: { type: 'string', maxLength: 100 } });
  if (operation.path.includes('{catalog}'))
    result.push({ in: 'path', name: 'catalog', required: true, schema: z.toJSONSchema(masterCatalogSchema) });
  if (operation.path.includes('{code}'))
    result.push({ in: 'path', name: 'code', required: true, schema: { type: 'string' } });
  if (operation.idempotent)
    result.push({ in: 'header', name: 'Idempotency-Key', required: true, schema: { type: 'string', format: 'uuid' } });
  if (operation.query) {
    const json = z.toJSONSchema(operation.query, { io: 'input' });
    for (const [name, schema] of Object.entries(json.properties ?? {}))
      result.push({ in: 'query', name, required: false, schema });
  }
  return result;
}
function operationDocument(operation: Operation): object {
  const envelopeFor = (response: z.ZodType) =>
    z.object({
      code: z.literal('OK'),
      message: z.string(),
      data: response,
      ...(operation.safeEnvelope ? {} : { traceId: z.string() }),
    });
  const variants = operation.responseVariants ?? [];
  const variantEnvelopes = variants.map((variant) => envelopeFor(variant.response));
  const successSchema =
    variantEnvelopes.length === 0
      ? z.toJSONSchema(envelopeFor(operation.response))
      : variantEnvelopes.length === 1
        ? z.toJSONSchema(variantEnvelopes[0]!)
        : z.toJSONSchema(
            z.union(variantEnvelopes as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]]),
          );
  const error = z.toJSONSchema(
    z.object({
      code: z.string(),
      message: z.string(),
      data: (
        operation.errorData ??
        z.object({
          references: z.array(z.object({ kind: z.string(), documentNo: z.string() })),
          total: z.number(),
          truncated: z.boolean(),
        })
      ).nullable(),
      traceId: z.string(),
    }),
  );
  const failures = Object.fromEntries(
    [401, 403, 404, 409, 413, 415, 422, 429, 500, ...(operation.path.startsWith('/maintenance/') ? [503] : [])].map((status) => [
      status,
      { description: '统一错误信封', content: { 'application/json': { schema: error } } },
    ]),
  );
  return {
    summary: operation.summary,
    'x-client-channel': operation.channel ?? 'public',
    parameters: parameters(operation),
    security: operation.channel ? [{ cookieAuth: [] }, { bearerAuth: [] }] : [],
    ...(variants.length
      ? {
          'x-response-variants': variants.map((variant) => ({
            channels: [...variant.channels],
            schema: z.toJSONSchema(variant.response),
          })),
        }
      : {}),
    ...(operation.rawBody
      ? {
          requestBody: {
            required: true,
            content: {
              'application/octet-stream': {
                schema: { type: 'string', format: 'binary', description: '完整 txt，最多 5 MiB；零字节代表空快照' },
              },
            },
          },
        }
      : {}),
    ...(operation.body
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: z.toJSONSchema(operation.body, { io: 'input' }) } },
          },
        }
      : {}),
    responses: {
      [operation.successStatus ?? 200]: {
        description: '成功',
        content: operation.responseMedia
          ? Object.fromEntries(
              (Array.isArray(operation.responseMedia) ? operation.responseMedia : [operation.responseMedia]).map(
                (media) => [media, { schema: { type: 'string', format: 'binary' } }],
              ),
            )
          : { 'application/json': { schema: successSchema } },
      },
      ...failures,
    },
  };
}
export function openApiDocument(): object {
  const paths: OpenApiPaths = {};
  for (const operation of operations) {
    const bucket = (paths[operation.path] ??= {});
    if (bucket[operation.method])
      throw new Error(`Duplicate OpenAPI operation: ${operation.method.toUpperCase()} ${operation.path}`);
    bucket[operation.method] = operationDocument(operation);
  }
  const shared = shareSchemas(paths);
  return {
    openapi: '3.1.0',
    info: { title: '茂智云仓 · 腈纶仓储管理系统 — 本地合成 API', version: '0.1.0' },
    servers: [{ url: 'http://127.0.0.1:4310/api/v1' }],
    paths: shared.paths,
    components: {
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'wms_session' },
        bearerAuth: { type: 'http', scheme: 'bearer' },
      },
      schemas: shared.schemas,
    },
  };
}
