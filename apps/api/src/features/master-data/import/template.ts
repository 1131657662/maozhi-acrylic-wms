import ExcelJS from 'exceljs';
import {
  masterImportKindLabels,
  requiresMasterConfigMigration,
  type MasterImportKind,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { masterConfigReady } from '../../../db/schema-support.ts';
import { AppError } from '../../../shared/errors.ts';
import { MASTER_IMPORT_MAX_BYTES, MASTER_IMPORT_MAX_ROWS, MASTER_IMPORT_XLSX_MEDIA } from './constants.ts';
import { importDefinitions } from './definitions.ts';
import { coreHeaders, customFieldHeader } from './headers.ts';
import { requireMasterImportReady } from './readiness.ts';

const DATA_TYPES: Record<string, string> = {
  text: '文本',
  number: '数字',
  date: '日期',
  select: '下拉',
  boolean: '布尔',
};

const EXAMPLES: Record<MasterImportKind, string[]> = {
  products: ['合成货主', '示例商品', '1.5dtex * 38mm', '', '', '', '', '', 'KG', '示例备注'],
  batches: ['合成货主', '示例商品', '1.5dtex * 38mm', 'B-EXAMPLE', '2026-01-01', '示例产地', '示例备注'],
  categories: ['CAT-EXAMPLE', '示例分类'],
  warehouses: ['示例仓库', '张三', '13800000000', '示例地址', '示例备注'],
  customers: ['示例客户', '张三', '13800000000', '示例地址', '示例备注'],
  owners: ['示例货主', '张三', '13800000000', '示例地址', '示例备注'],
  vehicles: ['京A12345', '张三', '13800000000', '示例备注'],
};

function kindRules(kind: MasterImportKind): string[][] {
  if (kind === 'products')
    return [['5. 请填写品名和规格。外部编码可以不填，填写时不能与同一货主的其他商品重复。分类、包装和单位请使用系统中已启用的选项。']];
  if (kind === 'batches')
    return [
      ['5. 批号必填；生产日期按 YYYY-MM-DD 填写，晚于今天只提示、不阻断。'],
      ['6. 本模板不导入等级，请勿自行添加等级列。需要记录等级时，请在入库单或出库单明细中选择批号后填写。'],
    ];
  if (kind === 'categories')
    return [
      ['5. 编码必填（字母/数字/下划线/短横线，≤64 字符，全库唯一）；名称为界面显示名。'],
      ['6. 编码已存在时该行按「跳过」处理，不覆盖既有分类。'],
    ];
  if (kind === 'warehouses')
    return [
      ['5. 名称必填；仓库编码由系统生成（W+2 位），导入不提供编码列。'],
      ['6. 联系人/电话/地址/备注为选填；填电话或地址时必须填联系人。'],
    ];
  if (kind === 'customers')
    return [
      ['5. 名称必填；客户编码由系统生成（C+5 位），导入不提供编码列。'],
      ['6. 联系人/电话/地址为选填；填电话或地址时必须填联系人（导入为该客户的联系人档案，不设为默认）。'],
    ];
  if (kind === 'owners')
    return [
      ['5. 请填货主名称，此列必填。'],
      ['6. 联系人/电话/地址为选填；填电话或地址时必须填联系人（导入为该货主的联系人档案，不设为默认）。'],
    ];
  return [['5. 车牌必填；按归一化车牌去重，已存在车牌的行走「跳过」，不覆盖既有档案。']];
}

/** 模板（P2-6/P11-1）：第一张表只有表头；第二张「填表说明」写规则、自定义字段与示例（不参与解析）。 */
export async function masterImportTemplate(
  db: Database,
  kind: MasterImportKind,
): Promise<{ fileName: string; mediaType: string; buffer: Buffer }> {
  await requireMasterImportReady(db);
  const catalogKind = requiresMasterConfigMigration(kind);
  if (catalogKind && !(await masterConfigReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用基础资料导入功能，请联系管理员处理。', 409);
  const definitions = catalogKind
    ? { all: [], active: [] }
    : await importDefinitions(db, kind === 'products' ? 'product' : 'batch');
  const headers = [
    ...coreHeaders(kind),
    ...definitions.active.map((definition) => customFieldHeader(definition.label)),
  ];
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('导入数据');
  sheet.addRow(headers);
  sheet.columns.forEach((column) => {
    column.width = 18;
  });
  const guide = workbook.addWorksheet('填表说明');
  const lines: string[][] = [
    [`${masterImportKindLabels[kind]}导入模板`],
    ['填写规则'],
    [
      '1. 第一行表头不要改名或删列；商品或批次的自定义字段列以「自定义字段：」开头，已停用的自定义字段不会出现。',
    ],
    [
      catalogKind
        ? '2. 每行一份基础资料档案；导入只新增、不更新已有档案，重复键作为「跳过」行报告（不覆盖、不报错）。'
        : '2. 每行填一个商品或批次。导入只新增档案，已有档案保持不变。品名和规格重复或批号重复的行会列入错误清单。',
    ],
    ['3. 先预览，再确认。预览时不新增档案，确认后只导入检查通过的行。跳过和报错的行均不导入，可下载错误行清单。'],
    [`4. 单次最多 ${MASTER_IMPORT_MAX_ROWS} 行，文件不超过 ${MASTER_IMPORT_MAX_BYTES / 1024 / 1024} MB；支持 .xlsx / .csv。`],
    ...kindRules(kind),
  ];
  if (!catalogKind) {
    lines.push(['自定义字段'], ['列名', '类型', '单位', '小数位', '必填']);
    if (definitions.active.length)
      for (const definition of definitions.active)
        lines.push([
          customFieldHeader(definition.label),
          DATA_TYPES[definition.dataType] ?? definition.dataType,
          definition.unit ?? '—',
          definition.decimalPlaces === null ? '—' : String(definition.decimalPlaces),
          definition.required ? '是' : '否',
        ]);
    else lines.push(['（当前未配置自定义字段）']);
  }
  const core = EXAMPLES[kind];
  lines.push(['示例行（仅供参考，不要直接提交）'], [
    ...core,
    ...Array<string>(Math.max(0, headers.length - core.length)).fill(''),
  ]);
  for (const line of lines) guide.addRow(line);
  guide.getColumn(1).width = 36;
  guide.getColumn(2).width = 24;
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  return {
    fileName: `${masterImportKindLabels[kind]}导入模板.xlsx`,
    mediaType: MASTER_IMPORT_XLSX_MEDIA,
    buffer,
  };
}
