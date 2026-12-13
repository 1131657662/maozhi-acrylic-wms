import { z } from 'zod';
import {
  stockAsOfExportPreviewSchema,
  stockAsOfExportQuerySchema,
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
      '按业务日期截止库存：effective_date<=截止日 23:59:59.999，只算已入账流水；P17 组合筛选（货主/仓库/型号多选、关键词、层、包吨范围、仅负库存、汇总视角、页签）；basis=auto 命中关账期末快照时优先读快照（vN），否则按流水重算并标「非关账原件」；returns 服务端分页，totals/warehouseTotals/summary 为全筛选结果；待确认清单不计入合计、不导出；versionToken 与 watermark 同值，贯穿查询/预览/下载',
  },
  {
    method: 'get',
    path: '/stock/as-of/export-preview',
    channel: 'web',
    query: stockAsOfExportQuerySchema,
    response: stockAsOfExportPreviewSchema,
    summary:
      'P17 截止库存导出预览（只读、不生成文件、不写审计）：返回布局/文件名/行数/货主数/商品数/货主明细/有效范围/口径/versionToken/上海生成时刻；>5 货主给 bulkNotice；单家预览仅本次下载',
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
      '导出处库存 XLSX/CSV：同一筛选全部行（忽略分页）+ 合计；layout=reconciliation 默认三工作表（对账汇总/商品汇总/分仓明细，每表注明截止日与有效范围、业务编码文本/包数整数/吨数四位），layout=legacy 保留旧 8 列单表；CSV 固定 8 列明细+合计；单货主先过滤再生成；versionToken 不一致 409 STOCK_AS_OF_STALE；超限 422；不含内部编码/UUID',
  },
];
