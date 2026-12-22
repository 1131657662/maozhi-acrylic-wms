-- 067 (R1-F05) 出库行结束（结束待发/短关）有效结束量可随数量更正重算，并保留原始结束证据与追加修订链。
-- 1) 放宽 p51_closure_qty_chk：允许「已结束但有效结束量为 0/0」的关闭行（是否结束以关闭行存在为准）；
-- 2) 新建追加式修订表 outbound_line_closure_revisions：seq=1 为原始结束记录（correction_id NULL），
--    seq>=2 为后续每次有效结束量变化（关联 correction_id）。
-- 只回填现有 outbound_line_closures 的当前值作为 seq=1 快照，不编造历史多次更正；不改数量/库存/流水/单据。
SET SESSION lock_wait_timeout=5;

ALTER TABLE outbound_line_closures
  DROP CHECK p51_closure_qty_chk,
  ADD CONSTRAINT p51_closure_qty_chk CHECK(cancelled_packages>=0 AND cancelled_weight_grams>=0);

CREATE TABLE outbound_line_closure_revisions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  closure_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  seq INT UNSIGNED NOT NULL,
  before_packages INT UNSIGNED NOT NULL,
  before_weight_grams BIGINT UNSIGNED NOT NULL,
  after_packages INT UNSIGNED NOT NULL,
  after_weight_grams BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  actor VARCHAR(80) NOT NULL,
  correction_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY outbound_closure_rev_seq(closure_id,seq),
  KEY outbound_closure_rev_corr(correction_id),
  KEY outbound_closure_rev_line(line_id),
  KEY outbound_closure_rev_order(order_id),
  CONSTRAINT outbound_closure_rev_closure_fk FOREIGN KEY(closure_id) REFERENCES outbound_line_closures(id) ON DELETE RESTRICT,
  CONSTRAINT outbound_closure_rev_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT outbound_closure_rev_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT outbound_closure_rev_actor_fk FOREIGN KEY(actor) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT outbound_closure_rev_corr_fk FOREIGN KEY(correction_id) REFERENCES document_corrections(id) ON DELETE RESTRICT,
  CONSTRAINT outbound_closure_rev_seq_chk CHECK(seq>=1)
) ENGINE=InnoDB;

INSERT INTO outbound_line_closure_revisions
  (id,closure_id,order_id,line_id,seq,before_packages,before_weight_grams,after_packages,after_weight_grams,
   reason,actor,correction_id,created_at)
SELECT UUID(),c.id,c.order_id,c.line_id,1,0,0,c.cancelled_packages,c.cancelled_weight_grams,
  c.reason,c.closed_by,NULL,c.closed_at
FROM outbound_line_closures c;
