-- P1-1 §7 迁移 032 验收 SQL（只读）。在克隆库迁移后执行，全部应为 0 或期望值。
-- 迁移前另存一份 7.2/7.8 指纹用于逐项对比。

-- 7.1 结构与约束
SELECT COUNT(*) AS old_table_absent FROM information_schema.tables
WHERE table_schema=DATABASE() AND table_name='master_suppliers';
SELECT COUNT(*) AS new_owner_columns FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='master_owners'
  AND column_name IN ('is_default','default_owner_guard','default_customer_code','preferred_measure_mode','preferred_pick_mode');
SELECT column_name FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='stock' AND index_name='PRIMARY' AND seq_in_index<=2
ORDER BY seq_in_index;
SELECT table_name,column_name,is_nullable FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name IN ('inbound_receipts','stock','stock_journal')
  AND column_name='owner_code';
SELECT COUNT(*) AS owner_fks FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND constraint_type='FOREIGN KEY'
  AND constraint_name IN ('inbound_owner_fk','outbound_owner_fk','stock_owner_fk','journal_owner_fk');
SELECT column_name,generation_expression FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='party_contacts' AND column_name='owner_code';
SELECT is_nullable FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='outbound_orders' AND column_name='customer_name';

-- 7.2 数量与恒等式（迁移前后逐项相等）
SELECT 'inbound_receipts' k,COUNT(*) c FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
UNION ALL SELECT 'outbound_shipments',COUNT(*) FROM outbound_shipments
UNION ALL SELECT 'outbound_shipment_lines',COUNT(*) FROM outbound_shipment_lines
UNION ALL SELECT 'stock',COUNT(*) FROM stock_aggregate
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'customers',COUNT(*) FROM master_customers
UNION ALL SELECT 'warehouses',COUNT(*) FROM master_warehouses
UNION ALL SELECT 'vehicles',COUNT(*) FROM master_vehicles
UNION ALL SELECT 'contacts',COUNT(*) FROM party_contacts
UNION ALL SELECT 'contact_defaults',COUNT(*) FROM party_contact_defaults
ORDER BY k;
SELECT warehouse_code,product_code,SUM(packages) pk,SUM(weight_tonnes) t
FROM stock_aggregate GROUP BY warehouse_code,product_code ORDER BY warehouse_code,product_code;
SELECT 'inbound' k,SUM(packages) pk,SUM(weight_tonnes) t FROM inbound_lines
UNION ALL SELECT 'outbound_plan',SUM(planned_packages),SUM(planned_weight_tonnes) FROM outbound_lines
UNION ALL SELECT 'shipment',SUM(packages),SUM(weight_grams)/1000000 FROM outbound_shipment_lines;

-- 7.3 货主与默认货主
SELECT COUNT(*) AS default_owners FROM master_owners WHERE is_default=1;
SELECT COUNT(*) AS non_default_owners FROM master_owners WHERE is_default=0;
SELECT COUNT(*) AS default_active_named FROM master_owners WHERE is_default=1 AND active=1 AND CHAR_LENGTH(TRIM(name))>0;
SELECT COUNT(*) AS default_inactive FROM master_owners WHERE is_default=1 AND active=0;
SELECT COUNT(*) AS s_counter FROM master_code_counters WHERE prefix='S' AND `last_value`>=1;
SELECT COUNT(*) AS legacy_null FROM master_owners WHERE is_default=0 AND legacy_code IS NULL;
SELECT COUNT(*) AS legacy_mismatch FROM master_owners WHERE is_default=0 AND legacy_code<>code;

-- 7.4 非空与孤儿（期望全 0）
SELECT
 (SELECT COUNT(*) FROM inbound_receipts WHERE owner_code IS NULL) inbound_null,
 (SELECT COUNT(*) FROM stock_aggregate WHERE owner_code IS NULL) stock_null,
 (SELECT COUNT(*) FROM stock_journal WHERE owner_code IS NULL) journal_null,
 (SELECT COUNT(*) FROM outbound_orders WHERE owner_code IS NULL) outbound_null,
 (SELECT COUNT(*) FROM inbound_receipts r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) inbound_orphan,
 (SELECT COUNT(*) FROM outbound_orders r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) outbound_orphan,
 (SELECT COUNT(*) FROM stock_aggregate r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) stock_orphan,
 (SELECT COUNT(*) FROM stock_journal r LEFT JOIN master_owners o ON o.code=r.owner_code WHERE o.code IS NULL) journal_orphan;

-- 7.5 流水与单据一致、历史留证（期望全 0；non_default_* 仅信息项，见下）
SELECT COUNT(*) AS inbound_journal_mismatch FROM stock_journal j JOIN inbound_receipts r ON r.id=j.inbound_receipt_id WHERE j.owner_code<>r.owner_code;
SELECT COUNT(*) AS outbound_journal_mismatch FROM stock_journal j JOIN outbound_orders o ON o.id=j.order_id WHERE j.owner_code<>o.owner_code;
-- 信息项（P1-1/P1-2 的 G0 期望 0，P1-3 放开默认货主限制后允许非默认货主数据，不参与失败判定）：
SELECT COUNT(*) AS inbound_non_default FROM inbound_receipts WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
SELECT COUNT(*) AS outbound_non_default FROM outbound_orders WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
SELECT COUNT(*) AS stock_non_default FROM stock_aggregate WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
SELECT COUNT(*) AS legacy_missing FROM inbound_receipts WHERE legacy_supplier_code IS NULL;
SELECT COUNT(*) AS owner_snapshot_present FROM inbound_receipts WHERE owner_name_snapshot IS NOT NULL;

-- 7.6 联系人（期望全 0 或空）
SELECT COUNT(*) AS invalid_party_type FROM party_contacts WHERE party_type NOT IN ('customer','owner');
SELECT COUNT(*) AS customer_orphan FROM party_contacts c LEFT JOIN master_customers cu ON cu.code=c.customer_code
 WHERE c.party_type='customer' AND cu.code IS NULL;
SELECT COUNT(*) AS owner_orphan FROM party_contacts c LEFT JOIN master_owners o ON o.code=c.owner_ref_code
 WHERE c.party_type='owner' AND o.code IS NULL;
SELECT COUNT(*) AS generated_mismatch FROM party_contacts WHERE owner_code<>COALESCE(customer_code,owner_ref_code);
SELECT party_type,party_code,COUNT(*) FROM party_contact_defaults GROUP BY party_type,party_code HAVING COUNT(*)>1;
SELECT COUNT(*) AS default_orphan FROM party_contact_defaults d
 LEFT JOIN party_contacts c ON c.id=d.contact_id AND c.party_type=d.party_type AND c.owner_code=d.party_code
 WHERE c.id IS NULL;
SELECT COUNT(*) AS default_owner_orphan FROM party_contact_defaults d LEFT JOIN master_owners o ON o.code=d.party_code
 WHERE d.party_type='owner' AND o.code IS NULL;

-- 7.8 客户名称为空（迁移前后三项相等）
SELECT
  SUM(customer_name IS NULL) AS name_null,
  SUM(customer_name='') AS name_empty,
  SUM(customer_code IS NOT NULL AND (customer_name IS NULL OR TRIM(customer_name)='')) AS code_without_name
FROM outbound_orders;

-- 7.9 G0（历史/信息项）：032~P1-2 期间「非默认货主库存必须为 0」；P1-3 起放开默认货主限制，
-- 该计数只作迁移前后对照，不再断言为 0。失败判定与 verify-owner-base.ts 的 informational 口径一致。
SELECT COUNT(*) AS non_default_stock FROM stock_aggregate
WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1);
