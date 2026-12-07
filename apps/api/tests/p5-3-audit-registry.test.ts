import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { auditAction, auditActions, auditObjectNames } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { saveOwnerCapability } from '../src/features/owner-capability/service.ts';
import { auditPredicate, eventProjection } from '../src/features/audit/query.ts';
import { projectAuditRows } from '../src/features/audit/projection.ts';
import type { WebAuditQuery } from '@wms/contracts';

const config = {
  schemaVersion: 1,
  product: { fields: [], search: { resultFields: ['name', 'model'] } },
  measure: { defaultMode: 'package_tonne', allowedModes: ['package_tonne', 'piece_weight'], productOverrides: [] },
  siteWork: { defaultPickMode: 'manual' },
  catalog: {
    enabled: true,
    format: 'whitespace_txt_v1',
    columns: { spec: 1, barcode: 2, weight: 3, productCode: null },
    weightUnit: 'kg',
    barcodeMode: 'full_exact',
  },
};

test('P5-3 审计登记：能力保存/旧目录复制中文可读可筛选，upload/publish 带 owner/版本字段', async () => {
  assert.equal(auditAction('owner.capability.save').label, '保存货主作业设置');
  assert.equal(auditAction('owner.capability.save').kind, 'master.owners');
  assert.equal(auditAction('catalog.copy_legacy').label, '复制旧目录为货主候选');
  assert.equal(auditAction('catalog.copy_legacy').kind, 'catalog');
  assert.equal(auditObjectNames['master.owners'], '货主');
  assert.ok(auditActions['catalog.upload']!.fields.includes('ownerVersionNo'));
  assert.ok(auditActions['catalog.publish']!.fields.includes('capabilityVersionId'));
  assert.ok(auditActions['catalog.upload']!.fields.includes('mappedCount'));
  // 事件投影按 registry 生成 target_kind，列表可按中文动作名筛选。
  assert.ok(eventProjection.includes("WHEN 'owner.capability.save' THEN 'master.owners'"));
  const predicate = auditPredicate({
    action: '货主作业设置',
    page: 1,
    pageSize: 20,
    direction: 'desc',
    sortBy: 'createdAt',
  } as unknown as WebAuditQuery);
  assert.match(predicate.sql, /action IN \(\?\)/);
  assert.ok(predicate.values.includes('owner.capability.save'));

  const c = await fixture();
  try {
    const saved = await saveOwnerCapability(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      input: { config, baseRevision: 0 },
      key: randomUUID(),
      actor,
    });
    assert.ok(saved.version.id);
    const rows = await c.db.all(
      `SELECT record_id,source,source_id,actor,channel,action,target_kind,target_id,target_no,target_label,result,
      effect_state,created_at,summary FROM (${eventProjection}) audit_records WHERE action='owner.capability.save'`,
    );
    assert.equal(rows.length, 1);
    const [projected] = await projectAuditRows(c.db, rows);
    assert.equal(projected!.action, '保存货主作业设置');
    assert.equal(projected!.objectType, '货主');
    assert.notEqual(projected!.action, '未识别');
  } finally {
    await c.dispose();
  }
});
