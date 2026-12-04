import ExcelJS from 'exceljs';
import { masterImportKindLabels, type MasterImportKind } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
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

function exampleRow(kind: MasterImportKind, columns: number): string[] {
  const core =
    kind === 'products'
      ? ['合成货主', '示例商品', '1.5dtex * 38mm', '', '', '', '', '', 'KG', '示例备注']
      : ['合成货主', '示例商品', '1.5dtex * 38mm', 'B-EXAMPLE', '2026-01-01', '示例产地', '示例备注'];
  return [...core, ...Array<string>(Math.max(0, columns - core.length)).fill('')];
}

/** 模板（P2-6）：第一张表只有表头；第二张「填表说明」写规则、自定义字段与示例（不参与解析）。 */
export async function masterImportTemplate(
  db: Database,
  kind: MasterImportKind,
): Promise<{ fileName: string; mediaType: string; buffer: Buffer }> {
  await requireMasterImportReady(db);
  const definitions = await importDefinitions(db, kind === 'products' ? 'product' : 'batch');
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
    ['1. 第一行表头不要改名或删列；自定义字段列以「自定义字段：」开头，停用字段不会出现。'],
    ['2. 每行一份商品/批次档案；导入只新增、不更新已有档案，重复品名+规格或批号会作为错误行报告。'],
    ['3. 先预览再确认：预览不创建档案，确认只落库预览通过行；错误行不落库，可导出错误行清单。'],
    [`4. 单次最多 ${MASTER_IMPORT_MAX_ROWS} 行，文件不超过 ${MASTER_IMPORT_MAX_BYTES / 1024 / 1024} MB；支持 .xlsx / .csv。`],
  ];
  if (kind === 'products')
    lines.push(['5. 品名与规格必填；外部编码可空、同一货主内唯一；商品分类必须是已启用分类。']);
  else
    lines.push(
      ['5. 批号必填；生产日期按 YYYY-MM-DD 填写，晚于今天只提示、不阻断。'],
      ['6. 批次导入不含「等级」列：等级属单据行信息（P3-3 起录入），批次主数据不保存等级。'],
    );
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
  lines.push(['示例行（仅供参考，不要直接提交）'], exampleRow(kind, headers.length));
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
