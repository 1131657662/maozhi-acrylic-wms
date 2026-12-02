-- 043 down：按依赖逆序删除作业事件、作业项、作业会话。
-- 作业清单是撤回/替换证据；migrate.ts 在任一表有数据时拒绝回退，不会静默丢历史。
DROP TABLE outbound_work_events;
DROP TABLE outbound_work_items;
DROP TABLE outbound_work_sessions;
