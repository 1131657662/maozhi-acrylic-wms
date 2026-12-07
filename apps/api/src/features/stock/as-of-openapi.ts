import { z } from 'zod';
import { stockAsOfExportQuerySchema, stockAsOfQuerySchema, stockAsOfSchema } from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const stockAsOfOperations: Operation[] = [
  {
    method: 'get',
    path: '/stock/as-of',
    channel: 'web',
    query: stockAsOfQuerySchema,
    response: stockAsOfSchema,
    summary:
      '按业务日期截止库存：effective_date<=截止日23:59:59.999，只算已入账流水，负数行标记；rows 服务端分页，totals/warehouseTotals 为全筛选结果，另返回截止日前未确认入/出库清单（不计入合计）',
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
      '导出截止库存 XLSX/CSV；同筛选全部行（忽略分页）+ 合计；中文表头，只写仓库/货主/商品名称与包吨，负数行标数据提示',
  },
];
