import { strict as assert } from 'node:assert';
import test from 'node:test';
import { draftKey } from '../src/components/form-protection/draft-storage';
import {
  batchDraftId,
  batchDraftLocked,
  mergeLockedDraftValues,
  productDraftId,
  productDraftLocked,
  sameDraftBase,
} from '../src/components/form-protection/draft-scope';

test('R03 商品草稿槽：行内新建按锁定货主隔离；编辑按商品编码；独立新建保持 new', () => {
  assert.equal(productDraftId({ lockOwnerCode: 'S0001' }), 'new:document:S0001');
  assert.equal(productDraftId({ lockOwnerCode: 'S0002' }), 'new:document:S0002');
  assert.notEqual(productDraftId({ lockOwnerCode: 'S0001' }), productDraftId({ lockOwnerCode: 'S0002' }));
  assert.equal(productDraftId({}), 'new');
  assert.equal(productDraftId({ editingCode: 'ACR-032' }), 'ACR-032');
  // 编辑态即使带锁定货主也按商品编码分槽，不落进单据行新建槽。
  assert.equal(productDraftId({ editingCode: 'ACR-032', lockOwnerCode: 'S0001' }), 'ACR-032');
  // 旧共享槽（new）只在无锁定新建时使用；锁定入口不会读到旧共享槽。
  assert.notEqual(productDraftId({ lockOwnerCode: 'S0001' }), 'new');
  // 落盘 key 同样互不共享。
  assert.notEqual(
    draftKey('admin', 'master-products', productDraftId({ lockOwnerCode: 'S0001' })),
    draftKey('admin', 'master-products', productDraftId({ lockOwnerCode: 'S0002' })),
  );
  assert.notEqual(
    draftKey('admin', 'master-products', productDraftId({ lockOwnerCode: 'S0001' })),
    draftKey('admin', 'master-products', 'new'),
  );
});

test('R03 商品草稿 locked：编辑锁已建档货主；单据行新建锁当前货主；不锁定返回 undefined', () => {
  assert.deepEqual(productDraftLocked({ lockOwnerCode: 'S0001' }), { ownerCode: 'S0001' });
  assert.deepEqual(productDraftLocked({ editingOwnerCode: 'S0009' }), { ownerCode: 'S0009' });
  // 编辑态优先已建档货主，不被入口锁定值覆盖。
  assert.deepEqual(productDraftLocked({ editingOwnerCode: 'S0009', lockOwnerCode: 'S0001' }), { ownerCode: 'S0009' });
  assert.equal(productDraftLocked({}), undefined);
});

test('R03 批次草稿槽：按场景 + 锁定货主 + 锁定商品隔离；同货主不同商品/场景均不共享', () => {
  const docAA = batchDraftId({ lockParties: true, lockSource: 'document', ownerCode: 'S0001', productId: 'p-A' });
  const docAB = batchDraftId({ lockParties: true, lockSource: 'document', ownerCode: 'S0001', productId: 'p-B' });
  const docBA = batchDraftId({ lockParties: true, lockSource: 'document', ownerCode: 'S0002', productId: 'p-A' });
  const productAA = batchDraftId({ lockParties: true, lockSource: 'product', ownerCode: 'S0001', productId: 'p-A' });
  assert.equal(docAA, 'new:document:S0001:p-A');
  assert.equal(productAA, 'new:product:S0001:p-A');
  assert.equal(new Set([docAA, docAB, docBA, productAA, 'new']).size, 5);
  // 缺省场景按单据行口径；未锁定（独立新建）保持 new；编辑按批次 id。
  assert.equal(batchDraftId({ lockParties: true, ownerCode: 'S0001', productId: 'p-A' }), docAA);
  assert.equal(batchDraftId({}), 'new');
  assert.equal(batchDraftId({ editingId: 'batch-9', lockParties: true, ownerCode: 'S0001', productId: 'p-A' }), 'batch-9');
  // 同名商品不同内部 id 不串槽。
  assert.notEqual(
    batchDraftId({ lockParties: true, lockSource: 'document', ownerCode: 'S0001', productId: 'p-1' }),
    batchDraftId({ lockParties: true, lockSource: 'document', ownerCode: 'S0001', productId: 'p-2' }),
  );
  assert.notEqual(
    draftKey('admin', 'product-batches', docAA),
    draftKey('admin', 'product-batches', docBA),
  );
});

test('R03 批次草稿 locked：编辑锁已建档货主/商品；锁定入口锁当前行货主/商品；独立新建不锁', () => {
  assert.deepEqual(batchDraftLocked({ editingOwnerCode: 'S0009', editingProductId: 'p-9' }), {
    ownerCode: 'S0009',
    productId: 'p-9',
  });
  assert.deepEqual(batchDraftLocked({ lockParties: true, ownerCode: 'S0001', productId: 'p-A' }), {
    ownerCode: 'S0001',
    productId: 'p-A',
  });
  assert.equal(batchDraftLocked({ lockParties: true }), undefined);
  assert.equal(batchDraftLocked({}), undefined);
  // undefined 的锁定字段不写入（不会用空值覆盖）。
  assert.deepEqual(batchDraftLocked({ lockParties: true, ownerCode: 'S0001', productId: undefined }), { ownerCode: 'S0001' });
});

test('R03 恢复锁定覆盖：旧草稿货主 A 在锁定货主 B 的入口恢复后仍为 B；其他字段保留', () => {
  const saved = { ownerCode: 'S0001', name: '旧草稿商品', model: '1.5D', memo: '保留备注' };
  const locked = productDraftLocked({ lockOwnerCode: 'S0002' });
  const restored = mergeLockedDraftValues(saved, locked);
  assert.equal(restored.ownerCode, 'S0002');
  assert.equal(restored.name, '旧草稿商品');
  assert.equal(restored.memo, '保留备注');
  // 原始对象不被修改。
  assert.equal(saved.ownerCode, 'S0001');
  // undefined 的锁定值不覆盖草稿中的其他字段；没有 locked 时原样返回。
  assert.deepEqual(mergeLockedDraftValues({ ownerCode: 'S0001', name: 'X' }, { ownerCode: undefined }), {
    ownerCode: 'S0001',
    name: 'X',
  });
  const unchanged = mergeLockedDraftValues({ ownerCode: 'S0001' }, undefined);
  assert.deepEqual(unchanged, { ownerCode: 'S0001' });
  // 批次：旧草稿 A/A 在锁定 B/B 入口恢复后为 B/B。
  const savedBatch = { ownerCode: 'S0001', productId: 'p-A', batchNo: 'B-001', memo: '草稿' };
  const restoredBatch = mergeLockedDraftValues(
    savedBatch,
    batchDraftLocked({ lockParties: true, ownerCode: 'S0002', productId: 'p-B' }),
  );
  assert.equal(restoredBatch.ownerCode, 'S0002');
  assert.equal(restoredBatch.productId, 'p-B');
  assert.equal(restoredBatch.batchNo, 'B-001');
});

test('R02 草稿基线比对：revision/digest/行身份顺序完全一致才可直接恢复', () => {
  const current = { revision: 4, digest: 'd'.repeat(64), lineIds: ['l1', 'l2'], baseValues: '{}' };
  assert.equal(sameDraftBase({ revision: 4, digest: 'd'.repeat(64), lineIds: ['l1', 'l2'], values: '{}' }, current), true);
  assert.equal(sameDraftBase({ revision: 3, digest: 'd'.repeat(64), lineIds: ['l1', 'l2'], values: '{}' }, current), false);
  assert.equal(sameDraftBase({ revision: 4, digest: 'e'.repeat(64), lineIds: ['l1', 'l2'], values: '{}' }, current), false);
  assert.equal(sameDraftBase({ revision: 4, digest: 'd'.repeat(64), lineIds: ['l2', 'l1'], values: '{}' }, current), false);
  assert.equal(sameDraftBase({ revision: 4, digest: 'd'.repeat(64), lineIds: ['l1'], values: '{}' }, current), false);
  assert.equal(sameDraftBase({ revision: 4, digest: 'd'.repeat(64), lineIds: ['l1', 'l2', 'l3'], values: '{}' }, current), false);
  // 旧草稿无 base → 不可直接恢复。
  assert.equal(sameDraftBase(undefined, current), false);
});
