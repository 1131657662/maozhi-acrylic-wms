import { z } from 'zod';
import {
  stockAsOfExportPreviewSchema,
  stockAsOfExportQuerySchema,
  stockAsOfModelOptionsQuerySchema,
  stockAsOfModelOptionsSchema,
  stockAsOfQuerySchema,
  stockAsOfSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const stockAsOfOperations: Operation[] = [
  {
    method: 'get',
    path: '/stock/as-of',
    channel: 'web',
    query: stockAsOfQuerySchema,
    response: stockAsOfSchema,
    summary:
      '按业务日期截止库存：effective_date<=截止日 23:59:59.999，只算已入账流水；P17 组合筛选（货主/仓库/型号多选、关键词、层、包吨范围、仅负库存、汇总视角、页签）；P19 新增精确 productCodes(≤200)/精确组合 cells(≤200，货主+仓库+商品，返回 cellsMeta 命中/无余额/失效分类)/综合搜索 searchText+searchField+searchExact（NFKC/大小写/分组，受字段权限）/from 来源与 batchWarning（批次/等级/实桶/单层转整款提示）；range 用业务名称/型号/允许的业务编码（不回显内部 code）；basis=auto 命中关账期末快照时优先读快照（vN），否则按流水重算并标「非关账原件」；服务端分页，totals/warehouseTotals/summary 为全筛选结果；versionToken v2 覆盖全量明细与有效导出字段配置，过期/任一明细或字段配置变化 409 STOCK_AS_OF_STALE；待确认清单不计入合计、不导出',
  },
  {
    method: 'get',
    path: '/stock/as-of/export-preview',
    channel: 'web',
    query: stockAsOfExportQuerySchema,
    response: stockAsOfExportPreviewSchema,
    summary:
      'P19 截止库存导出预览（只读、不生成文件、不写审计）：返回布局/文件名/行数/货主数/仓库数/商品数/货主明细/有效范围/口径/versionToken/上海生成时刻；新增服务端全量分组三工作表预览 previews（对账汇总/商品汇总/分仓明细：每表前 5 行+分组总数+合计行，含第 201 行同款，不依赖前端 200 行）；带 versionToken 也校验 409；>5 货主给 bulkNotice；单家预览仅本次下载；失效 cells 422',
  },
  {
    method: 'get',
    path: '/stock/as-of/export',
    channel: 'web',
    query: stockAsOfExportQuerySchema,
    response: z.string(),
    responseMedia: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
    ],
    summary:
      '导出处库存 XLSX/CSV：同一筛选全部行（忽略分页）+ 合计；layout=reconciliation 默认三工作表（对账汇总/商品汇总/分仓明细，每表注明截止日与有效范围、业务编码文本/包数整数/吨数四位；P19 冻结表头第 8 行、长名称/型号换行与行高、表头/合计加粗+底纹；静态值无公式/无表对象/无仓库块），layout=legacy 保留旧 8 列单表（表头第 1 行冻结）；CSV 固定 8 列明细+合计；单货主先过滤再生成；versionToken 不一致 409 STOCK_AS_OF_STALE；失效 cells 422；超限 422；不含内部编码/UUID',
  },
  {
    method: 'get',
    path: '/stock/as-of/model-options',
    channel: 'web',
    query: stockAsOfModelOptionsQuerySchema,
    response: stockAsOfModelOptionsSchema,
    summary:
      'P19 截止型号候选（只读）：按截止日（默认上海今天，未来 422）/货主/仓库/层/basis 返回实际有记录商品（含仅待确认并标注 pendingOnly）；字段含型号/品名/业务编码（受字段权限）/包/吨/仓库数/货主；与关账快照/按流水重算同源同快照；关键词与综合搜索共用归一化/字段权限；分页 pageSize≤200；选择后按精确 productCodes 查询截止',
  },
];
