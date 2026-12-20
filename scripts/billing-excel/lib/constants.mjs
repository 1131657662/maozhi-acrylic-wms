export const TEMPLATE_KEY = 'billing-check-standard-monthly';
export const TEMPLATE_VERSION = '1.1.0';
export const SCHEMA_VERSION = 'billing-check-frozen-invoice@1.1.0';
export const MANIFEST_SCHEMA_VERSION = 'billing-excel-manifest@1.1.0';
export const TEMPLATE_FILE = 'billing-check-standard-monthly-v1.1.0.xlsx';
export const MANIFEST_FILE = 'billing-check-standard-monthly-v1.1.0.json';
export const STALE_SENTINEL = -999999;
export const SHEETS = ['费用汇总', '分月分仓汇总', '仓储明细', '型号仓租明细', '包库租金明细', '装卸明细', '附加费明细', '装柜核对'];

export const STYLE = Object.freeze({
  TITLE: 'title',
  BAND: 'band',
  META_LABEL: 'metaLabel',
  META_VALUE: 'metaValue',
  HEADER: 'header',
  DATA: 'data',
  DATA_ALT: 'dataAlt',
  SUBTOTAL: 'subtotal',
  TOTAL: 'total',
  NOTE: 'note',
});

export const FMT = Object.freeze({
  MONEY: '#,##0.00',
  TONNES: '0.0000',
  PRICE: '#,##0.00',
  PRICE6: '#,##0.000000',
  RAW10: '0.0000000000',
  INTEGER: '0',
  TEXT: '@',
});

export const PAGE_DEFAULTS = Object.freeze({
  paperSize: 9,
  orientation: 'landscape',
  fitToPage: true,
  fitToWidth: 1,
  fitToHeight: 0,
  horizontalCentered: true,
  margins: { left: 0.3, right: 0.3, top: 0.55, bottom: 0.55, header: 0.2, footer: 0.2 },
});

export const LABELS = Object.freeze({
  versionKind: { original: '原版', correction: '更正版' },
  direction: { inbound: '入库', outbound: '出库' },
  surchargeMode: { quantity_price: '数量×单价', direct_amount: '直接填应收' },
  packageMode: { fixed_monthly: '约定月租', area_unit_price: '面积×月单价' },
  containerType: { large: '大柜', small: '小柜' },
});

export const MANIFEST_PATH = '../../docs/references/billing-templates/manifests/' + MANIFEST_FILE;
export const TEMPLATE_REL_PATH = 'templates/' + TEMPLATE_FILE;
