import { strict as assert } from 'node:assert';
import test from 'node:test';
import { stockAsOfHref, stockAsOfHrefFromParams } from '../src/features/stock/as-of-href';

const query = (href: string) => new URL(href, 'http://wms.local').searchParams;

test('F11 默认视图生效参数生成截止链接：owner/warehouseCodes/warehouse 保留', () => {
  const link = stockAsOfHrefFromParams(
    { scope: 'inventory', owner: 'OWNER-A', warehouseCodes: 'WH-01,WH-02', warehouse: '二号仓' },
    'all',
  );
  const params = query(link.href);
  assert.equal(new URL(link.href, 'http://wms.local').pathname, '/stock/as-of');
  assert.equal(params.get('ownerCodes'), 'OWNER-A');
  assert.equal(params.get('warehouseCodes'), 'WH-01,WH-02');
  assert.equal(params.get('warehouse'), '二号仓');
  assert.deepEqual(link.dropped, []);
  assert.equal(link.rangeChange, false);
  // 兼容旧键 ownerCodes（仅当规范键 owner 不存在时兜底）。
  assert.equal(query(stockAsOfHrefFromParams({ ownerCodes: ' OWNER-B ' }, 'all').href).get('ownerCodes'), 'OWNER-B');
  assert.equal(
    query(stockAsOfHrefFromParams({ owner: 'OWNER-A', ownerCodes: 'OWNER-B' }, 'all').href).get('ownerCodes'),
    'OWNER-A',
  );
});

test('F11 生效参数承接关键词/精确商品/数值范围/negativeStock；不写 page/sort/scope', () => {
  const link = stockAsOfHrefFromParams(
    {
      scope: 'inventory',
      page: '3',
      pageSize: '20',
      sortBy: 'weightGrams',
      direction: 'asc',
      keyword: ' 丙烯 ',
      productModel: 'MODEL-1',
      searchText: '片段',
      searchField: 'productName',
      searchExact: '1',
      productCodes: 'P-002,P-001',
      productCode: 'P-001',
      product: '不应写入的模糊商品',
      packagesMin: '1',
      packagesMax: '9',
      weightGramsMin: '100',
      weightGramsMax: '900',
      negativeStock: 'true',
      layer: 'aggregate',
    },
    'all',
  );
  const params = query(link.href);
  assert.equal(params.get('keyword'), '丙烯');
  assert.equal(params.get('productModel'), 'MODEL-1');
  assert.equal(params.get('searchText'), '片段');
  assert.equal(params.get('searchField'), 'productName');
  assert.equal(params.get('searchExact'), '1');
  // 精确商品合并去重；有精确商品时不再带模糊 product。
  assert.equal(params.get('productCodes'), 'P-002,P-001');
  assert.equal(params.has('product'), false);
  assert.equal(params.get('packagesMin'), '1');
  assert.equal(params.get('packagesMax'), '9');
  assert.equal(params.get('weightGramsMin'), '100');
  assert.equal(params.get('weightGramsMax'), '900');
  assert.equal(params.get('negativeOnly'), '1');
  for (const key of ['page', 'pageSize', 'sortBy', 'direction', 'scope', 'layer', 'owner'])
    assert.equal(params.has(key), false, `${key} 不应写入截止链接`);
  assert.equal(link.rangeChange, false);
  assert.deepEqual(link.dropped, []);
  // 仅模糊商品时保留 product；negativeStock=0/false 不转 negativeOnly。
  const fuzzy = query(stockAsOfHrefFromParams({ product: ' 腈纶 ', negativeStock: 'false' }, 'all').href);
  assert.equal(fuzzy.get('product'), '腈纶');
  assert.equal(fuzzy.has('negativeOnly'), false);
});

test('F11 不可承接条件进入 dropped；batchNo/grade/split/单层 => from 与 rangeChange', () => {
  const batch = stockAsOfHrefFromParams(
    {
      owner: 'OWNER-A',
      batchNo: 'B-01',
      grade: 'A',
      split: 'bucket',
      productMode: 'exact',
      attributes: 'color=white',
      hasPending: '1',
      zeroStock: 'false',
      planGap: '0',
    },
    'all',
  );
  const batchParams = query(batch.href);
  assert.equal(batchParams.get('from'), 'batch');
  assert.equal(batch.rangeChange, true);
  // 批号/等级/分行等无法承接：显式提示，不写入可承接键；0/false 不算启用。
  assert.deepEqual(batch.dropped, ['productMode', 'batchNo', 'grade', 'split', 'hasPending', 'attributes']);
  assert.equal(batchParams.has('batchNo'), false);
  assert.equal(batchParams.has('grade'), false);
  assert.equal(batchParams.has('split'), false);

  const grade = stockAsOfHrefFromParams({ grade: 'B' }, 'all');
  assert.equal(query(grade.href).get('from'), 'grade');
  assert.equal(grade.rangeChange, true);

  const bucketSplit = stockAsOfHrefFromParams({ split: 'bucket' }, 'all');
  assert.equal(query(bucketSplit.href).get('from'), 'bucket');

  const layer = stockAsOfHrefFromParams({ keyword: '腈纶' }, 'aggregate');
  assert.equal(query(layer.href).get('layer'), 'aggregate');
  assert.equal(query(layer.href).get('from'), 'layer');
  assert.equal(layer.rangeChange, true);

  // 精确商品超过 200 个：不截断成空条件，进入 dropped 并提示。
  const many = Array.from({ length: 201 }, (_, index) => `P-${index}`).join(',');
  const overLimit = stockAsOfHrefFromParams({ productCodes: many }, 'all');
  assert.equal(query(overLimit.href).has('productCodes'), false);
  assert.ok(overLimit.dropped.includes('productCodes'));
  // 200 个仍可承接。
  const within = stockAsOfHrefFromParams({ productCodes: Array.from({ length: 200 }, (_, index) => `P-${index}`).join(',') }, 'all');
  assert.equal(query(within.href).get('productCodes')?.split(',').length, 200);
  assert.equal(within.dropped.includes('productCodes'), false);
});

test('F11 URL 包装与生效参数包装对显式 URL 等价（旧 helper 兼容）', () => {
  const explicit = new URLSearchParams(
    'owner=OWNER-A&warehouseCodes=WH-01&warehouse=二号仓&keyword=丙烯&productCode=P-001&packagesMin=2&weightGramsMax=500&negativeStock=1&layer=aggregate&batchNo=B-01&productMode=exact&page=3&sortBy=weightGrams&direction=asc',
  );
  const wrapped = stockAsOfHref(explicit, 'aggregate');
  const effective = stockAsOfHrefFromParams(Object.fromEntries(explicit), 'aggregate');
  assert.deepEqual(wrapped, effective);
  const params = query(wrapped.href);
  assert.equal(params.get('ownerCodes'), 'OWNER-A');
  assert.equal(params.get('warehouseCodes'), 'WH-01');
  assert.equal(params.get('warehouse'), '二号仓');
  assert.equal(params.get('keyword'), '丙烯');
  assert.equal(params.get('productCodes'), 'P-001');
  assert.equal(params.get('layer'), 'aggregate');
  assert.equal(params.get('from'), 'batch');
  assert.equal(params.get('negativeOnly'), '1');
  assert.equal(params.has('page'), false);
  assert.equal(params.has('sortBy'), false);
  assert.equal(wrapped.rangeChange, true);
  assert.ok(wrapped.dropped.includes('batchNo'));
  assert.ok(wrapped.dropped.includes('productMode'));

  // 空条件仍回 /stock/as-of。
  assert.deepEqual(stockAsOfHrefFromParams({ scope: 'inventory', page: '1' }, 'all'), {
    href: '/stock/as-of',
    dropped: [],
    rangeChange: false,
  });
  assert.equal(stockAsOfHref(new URLSearchParams(), 'all').href, '/stock/as-of');
});
