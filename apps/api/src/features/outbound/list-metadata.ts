// The aliases are fixed by the outbound read queries.
export const outboundCreatorSql = `(SELECT NULLIF(TRIM(log.actor),'') FROM operation_log log
    WHERE log.target_id=o.id AND log.action='outbound.plan.create' AND (log.result='success' OR log.result IS NULL)
    ORDER BY log.id LIMIT 1)`;

export const outboundListMetadata = `(o.source_id IS NOT NULL OR o.status IN ('audited','submit')) AS historyReadOnly,
  ${outboundCreatorSql} AS createdBy`;
