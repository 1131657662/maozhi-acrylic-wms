import { masterImportKindLabels, type MasterImportKind } from '@wms/contracts';

/**
 * P2-6 导入抽屉文案（商品/批次共用）：界面只出现业务中文，
 * 不展示货主编码、任务 id 或内部键；阈值类数字由常量集中提供。
 */
export const importCopy = {
  entry: {
    products: '导入商品',
    batches: '导入批次',
    categories: '导入分类',
    warehouses: '导入仓库',
    customers: '导入客户',
    owners: '导入货主',
    vehicles: '导入车辆',
  } satisfies Record<MasterImportKind, string>,
  title: (kind: MasterImportKind) => `${masterImportKindLabels[kind]}导入`,
  hint: '请按模板填表。导入只新增档案。已有资料不会被覆盖，请在预览中核对跳过和报错的行。',
  templateHint: '模板含数据表与填表说明；表头不要改名或增删列。',
  template: '下载模板',
  templateLoading: '正在准备模板',
  pick: '选择表格文件',
  pickHint: '支持 .xlsx / .csv；单次不超过 2000 行、2 MB。',
  selected: '已选择',
  reselect: '重新选择文件',
  preview: '预览',
  previewing: '正在预览',
  downloadErrors: '导出错误行',
  errorsFile: (kind: MasterImportKind) => `${masterImportKindLabels[kind]}导入错误行.csv`,
  columns: {
    row: '行号',
    status: '结论',
    productAction: '商品处理',
    owner: '货主',
    name: '品名',
    catalogName: '名称',
    plate: '车牌',
    code: '编码',
    model: '规格',
    batchNo: '批号',
    reason: '原因 / 提示',
  },
  status: { ready: '可导入', skip: '跳过', created: '已新增', skipped: '已跳过', error: '错误' },
  /** 错误行清单表头（P2-6 §9）：列名固定为「原因」。 */
  csvReason: '原因',
  productAction: { create: '将新建商品', reuse: '复用现有商品' },
  summary: (total: number, valid: number, errors: number, skipped = 0) =>
    `共 ${total} 行：可导入 ${valid} 行，${skipped ? `跳过 ${skipped} 行，` : ''}错误 ${errors} 行`,
  previewProducts: (count: number) => `确认后将新建 ${count} 个商品`,
  previewBatches: (batches: number, products: number, reused: number) =>
    `确认后将新增 ${batches} 个批次、${products} 个商品。有 ${reused} 行会使用已有商品档案。`,
  previewBatchesNoReuse: (batches: number, products: number) => `确认后将新建 ${batches} 个批次、${products} 个商品`,
  previewCatalog: (kind: MasterImportKind, count: number) =>
    `确认后将新增 ${count} ${kind === 'vehicles' ? '辆车辆' : `个${masterImportKindLabels[kind]}`}`,
  noErrors: '没有错误行，可以确认导入',
  noValid: '没有可导入的行，请修改文件后重新上传',
  confirm: '确认导入',
  confirmTitle: '确认导入？',
  confirmContent: (summary: string) => `${summary}，是否继续？`,
  confirmHint: '确认后会新增档案并刷新列表；错误行不会导入。',
  confirmedSummary: (created: number, failed: number, skipped = 0) =>
    `已新增 ${created} 行，${skipped ? `跳过 ${skipped} 行，` : ''}错误 ${failed} 行`,
  confirmedBatches: (batches: number, products: number) => `新增批次 ${batches} 个、商品 ${products} 个。`,
  done: '完成',
  close: '关闭',
  reuploadHint: '预览已过期或内容已被他人修改，请重新上传并预览。',
  reupload: '重新预览',
  previewFailed: '请按提示核对文件内容后重试。',
  confirmFailed: '请先在资料列表中核对本次导入结果，再决定是否重试。',
  templateFailed: '模板下载失败',
} as const;

/** 抽屉与结果表尺寸：集中常量，避免页面散落裸值。 */
export const IMPORT_UI = {
  drawerWidth: 'min(1040px,100%)',
  tableScrollY: 360,
  pageSize: 20,
  pageSizes: [20, 50, 100] as const,
  reasonMissing: '—',
} as const;
