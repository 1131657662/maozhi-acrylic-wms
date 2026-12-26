import test from 'node:test';
import assert from 'node:assert/strict';
import {
  miniappCapabilityFieldKeySchema,
  miniappCatalogLookupSchema,
  miniappDocInboundItemSchema,
  miniappDocOutboundItemSchema,
  miniappDocOutboundLineSchema,
  miniappOutboundBucketOptionsSchema,
  miniappOutboundDocFieldsSchema,
  miniappProductOrderSchema,
  miniappRawFieldKeySchema,
  miniappRawFieldValuesSchema,
  miniappStockAggregateRowSchema,
  miniappStockBucketRowSchema,
  miniappStockDisplaySchema,
  outboundBucketOptionsSchema,
} from '@wms/contracts';

const outboundLine = {
  lineId: 'L-1',
  lineNo: 1,
  productCode: '002',
  productName: '短纤',
  productModel: 'H815B1.7RE64',
  contractNo: null,
  measureMode: 'package_tonne' as const,
  batchNo: null,
  grade: null,
  packageType: '包',
  plannedPackages: 1,
  plannedWeightGrams: 300000,
  scanPackages: null,
  scanWeightGrams: null,
  actualPackages: 0,
  actualWeightGrams: 0,
  remainingPackages: 1,
  remainingWeightGrams: 300000,
  cancelledPackages: 0,
  cancelledWeightGrams: 0,
  customFields: { line_note: '优先装车' },
  customFieldsByObject: { product: { color: '本白' } },
  customFieldOrderByObject: { product: ['color'] },
  matchedFields: [],
};

const outboundItem = {
  id: 'O-1',
  orderNo: 'CK-1',
  status: 'open',
  vehicleNo: '苏A-1',
  customerName: '客户',
  ownerCode: 'S0001',
  ownerName: '货主',
  warehouseCode: 'W1',
  warehouseName: '仓库',
  businessDate: null,
  effectiveBusinessDate: null,
  createdAt: '2026-12-23T00:00:00.000Z',
  lineCount: 1,
  plannedPackages: 1,
  plannedWeightGrams: 300000,
  scanPackages: null,
  scanWeightGrams: null,
  actualPackages: 0,
  actualWeightGrams: 0,
  customFields: { urgent: true, remark: '首行' },
  customFieldsByObject: { owner: { trade_name: '货主别称' } },
  matchedHeaderFields: [],
  matchedLines: [outboundLine],
};

const stockBase = {
  key: 'k',
  warehouseCode: 'W1',
  warehouseName: '仓库',
  ownerCode: 'S0001',
  ownerName: '货主',
  productCode: '002',
  productName: '短纤',
  productModel: 'H815B1.7RE64',
  customFields: { color: '本白' },
  customFieldsByObject: { owner: { trade_name: '货主别称' } },
  display: { viewFields: ['cf:color'] },
  matchedFields: [],
};

test('Phase 2a raw fieldKey / capability cf: 正负规则与值类型', () => {
  assert.equal(miniappRawFieldKeySchema.safeParse('color').success, true);
  assert.equal(miniappRawFieldKeySchema.safeParse('external_code').success, true);
  assert.equal(miniappRawFieldKeySchema.safeParse('cf:color').success, false);
  assert.equal(miniappRawFieldKeySchema.safeParse('Color').success, false);
  assert.equal(miniappRawFieldKeySchema.safeParse('a').success, false);

  assert.equal(miniappCapabilityFieldKeySchema.safeParse('cf:color').success, true);
  assert.equal(miniappCapabilityFieldKeySchema.safeParse('cf:external_code').success, true);
  assert.equal(miniappCapabilityFieldKeySchema.safeParse('color').success, false);
  assert.equal(miniappCapabilityFieldKeySchema.safeParse('cf:Color').success, false);
  assert.equal(miniappCapabilityFieldKeySchema.safeParse('cf:externalCode').success, false);

  assert.equal(miniappRawFieldValuesSchema.safeParse({ flag: false, zero: 0, text: 'x' }).success, true);
  assert.equal(miniappRawFieldValuesSchema.safeParse({ 'cf:color': '本白' }).success, false);
  assert.equal(miniappRawFieldValuesSchema.safeParse({ color: Number.NaN }).success, false);
  assert.equal(miniappProductOrderSchema.safeParse({ product: ['color', 'external_code'] }).success, true);
  assert.equal(miniappProductOrderSchema.safeParse({ product: ['cf:color'] }).success, false);
  assert.equal(miniappProductOrderSchema.safeParse({}).success, false);
  assert.equal(miniappStockDisplaySchema.safeParse({ viewFields: ['cf:color'] }).success, true);
  assert.equal(miniappStockDisplaySchema.safeParse({ viewFields: ['color'] }).success, false);
  assert.equal(miniappStockDisplaySchema.safeParse({}).success, false);
});

test('Phase 2a strict 必返/未知键：field-context / catalog / docs / stock / bucket', () => {
  const fieldContext = {
    documentType: 'outbound',
    documentId: 'O-1',
    asOf: '2026-12-23T00:00:00.000Z',
    header: { customFields: {}, customFieldsByObject: { owner: { trade_name: '货主别称' } } },
    lines: [
      {
        lineId: 'L-1',
        customFields: { line_note: '优先装车' },
        customFieldsByObject: { product: { color: '本白' }, batch: { grade_note: 'A' } },
        customFieldOrderByObject: { product: ['color'] },
        customFieldSearchKeysByObject: { outbound_line: ['line_note'], product: ['color'], batch: ['grade_note'] },
      },
    ],
  };
  assert.equal(miniappOutboundDocFieldsSchema.safeParse(fieldContext).success, true);
  assert.equal(
    miniappOutboundDocFieldsSchema.safeParse({ ...fieldContext, lines: [{ ...fieldContext.lines[0], extra: 1 }] }).success,
    false,
  );
  assert.equal(
    miniappOutboundDocFieldsSchema.safeParse({ ...fieldContext, documentType: 'inbound' }).success,
    false,
  );
  assert.equal(
    miniappOutboundDocFieldsSchema.safeParse({
      ...fieldContext,
      lines: [{ ...fieldContext.lines[0], customFields: { line_note: '优先装车', line_flag: false } }],
    }).success,
    true,
  );
  assert.equal(
    miniappOutboundDocFieldsSchema.safeParse({
      ...fieldContext,
      lines: [{ ...fieldContext.lines[0], customFieldOrderByObject: { product: ['cf:color'] } }],
    }).success,
    false,
  );

  const catalog = {
    found: true,
    barcode: 'B1',
    ownerCode: 'S0001',
    sourceSpec: '规格',
    weightGrams: 300000,
    mappingStatus: 'mapped',
    productName: '短纤',
    productModel: 'M1',
    productCode: '002',
    productExternalCode: null,
    customFields: { color: '本白' },
    customFieldsByObject: { owner: { trade_name: '货主别称' } },
    customFieldOrderByObject: { product: ['color'] },
  };
  assert.equal(miniappCatalogLookupSchema.safeParse(catalog).success, true);
  const { customFields: _cf, ...missing } = catalog;
  assert.equal(miniappCatalogLookupSchema.safeParse(missing).success, false);
  assert.equal(
    miniappCatalogLookupSchema.safeParse({ ...catalog, customFieldsByObject: { product: { color: '本白' } } }).success,
    false,
  );

  assert.equal(miniappDocOutboundLineSchema.safeParse(outboundLine).success, true);
  assert.equal(
    miniappDocOutboundLineSchema.safeParse({ ...outboundLine, customFieldsByObject: { owner: { trade_name: 'x' } } }).success,
    false,
  );
  assert.equal(
    miniappDocOutboundLineSchema.safeParse({ ...outboundLine, customFieldSearchKeysByObject: { outbound_line: [] } }).success,
    false,
  );
  const { matchedFields: _mf, ...lineMissingMatched } = outboundLine;
  assert.equal(miniappDocOutboundLineSchema.safeParse(lineMissingMatched).success, false);
  assert.equal(miniappDocOutboundItemSchema.safeParse(outboundItem).success, true);
  const { matchedHeaderFields: _mh, ...itemMissingHeader } = outboundItem;
  assert.equal(miniappDocOutboundItemSchema.safeParse(itemMissingHeader).success, false);
  assert.equal(
    miniappDocOutboundItemSchema.safeParse({ ...outboundItem, ownerCode: undefined }).success,
    false,
  );
  assert.equal(
    miniappDocInboundItemSchema.safeParse({
      id: 'I-1',
      receiptNo: 'RK-1',
      status: null,
      postingState: 'pending',
      vehicleNo: null,
      deliveryNo: null,
      ownerCode: 'S0001',
      ownerName: '货主',
      warehouseCode: 'W1',
      warehouseName: '仓库',
      businessDate: null,
      effectiveBusinessDate: null,
      createdAt: '2026-12-23T00:00:00.000Z',
      lineCount: 0,
      packages: 1,
      weightGrams: 300000,
      customFields: {},
      customFieldsByObject: {},
      matchedHeaderFields: [],
      matchedLines: [],
    }).success,
    true,
  );

  const aggregate = { ...stockBase, layer: 'aggregate', packages: 1, weightGrams: 300000 };
  assert.equal(miniappStockAggregateRowSchema.safeParse(aggregate).success, true);
  assert.equal(
    miniappStockAggregateRowSchema.safeParse({ ...aggregate, display: { viewFields: ['color'] } }).success,
    false,
  );
  assert.equal(
    miniappStockAggregateRowSchema.safeParse({ ...aggregate, customFieldsByObject: { batch: {} } }).success,
    false,
  );
  const { display: _d, ...aggregateMissingDisplay } = aggregate;
  assert.equal(miniappStockAggregateRowSchema.safeParse(aggregateMissingDisplay).success, false);
  const bucket = {
    ...stockBase,
    layer: 'bucket',
    batchNo: 'B1',
    grade: 'A',
    pieceWeightGrams: 300000,
    pieces: 1,
    weightGrams: 300000,
    customFieldsByObject: { batch: { grade_note: 'A' }, owner: { trade_name: '货主别称' } },
  };
  assert.equal(miniappStockBucketRowSchema.safeParse(bucket).success, true);
  assert.equal(
    miniappStockBucketRowSchema.safeParse({ ...bucket, customFieldsByObject: { product: {} } }).success,
    false,
  );
});

test('Phase 2a bucket channel strict extend：legacy 原样、miniapp 必返投影', () => {
  const legacyBucket = {
    id: 'L-1::',
    batchId: null,
    batchNo: null,
    grade: null,
    pieceWeightGrams: 300000,
    pieces: 1,
    weightGrams: 300000,
  };
  const legacyLine = {
    lineId: 'L-1',
    measureMode: 'piece_weight' as const,
    productCode: '002',
    productName: '短纤',
    batchId: null,
    batchNo: null,
    grade: null,
    buckets: [legacyBucket],
  };
  const legacyRoot = { revision: 0, digest: 'a'.repeat(64), lines: [legacyLine] };
  assert.equal(outboundBucketOptionsSchema.safeParse(legacyRoot).success, true);
  assert.equal(miniappOutboundBucketOptionsSchema.safeParse(legacyRoot).success, false);

  const miniappRoot = {
    ...legacyRoot,
    lines: [
      {
        ...legacyLine,
        buckets: [
          {
            ...legacyBucket,
            customFieldsByObject: { product: { color: '本白' }, owner: { trade_name: '货主别称' } },
            customFieldOrderByObject: { product: ['color'] },
            customFieldSearchKeysByObject: { product: ['color'], batch: [] },
          },
        ],
      },
    ],
  };
  assert.equal(miniappOutboundBucketOptionsSchema.safeParse(miniappRoot).success, true);
  assert.equal(
    miniappOutboundBucketOptionsSchema.safeParse({
      ...miniappRoot,
      lines: [{ ...miniappRoot.lines[0], extra: true }],
    }).success,
    false,
  );
});
