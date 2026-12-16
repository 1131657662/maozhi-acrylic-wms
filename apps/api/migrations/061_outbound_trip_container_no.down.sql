-- 061 down：回退趟次柜号列；存在任一非空柜号业务值（含 cancelled 趟）时由 migrate.ts 守卫拒绝（先于 DDL）。
SET SESSION lock_wait_timeout=5;

ALTER TABLE outbound_trips
  DROP COLUMN container_no;
