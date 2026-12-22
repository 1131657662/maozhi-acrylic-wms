export const formCopy = {
  unsaved: '有未保存的修改',
  leave: '有未保存的修改，确定离开？本机草稿会保留。',
  keep: '继续编辑',
  abandon: '放弃修改',
  restore: '恢复',
  discard: '丢弃',
  found: '发现未提交的草稿',
  local: '草稿只保存在本机，恢复后请核对再提交。',
  unavailable: '本机草稿暂时无法保存，请勿关闭页面',
  pendingUnavailable: '本机暂时无法保存这次提交记录，刷新页面后可能无法核对是否已生成单据，请先在单据列表核对。',
  submitting: '提交中…',
  batchReverseReasonRequired: '请填写批量撤销原因',
  batchReverseUnknownHint: '批量撤销结果暂时无法确认。已保留本次提交内容，请先核对单据与操作记录。',
};
export const DRAFT_DELAY_MS = 2_000;
export const slotCopy = {
  saved: (time: string) => '草稿已保存 ' + time,
  resume: (origin: string) => '继续上次填写（' + origin + '）',
  copied: (number: string) => '复制自 ' + number,
  restart: '重新开始（清空草稿）',
  stale: '这份草稿已超过 30 天未更新，可以继续填写或清空草稿。',
  changed: '草稿已在其他标签页更新',
  removed: '草稿已在其他标签页清空',
  latest: '载入最新',
  leave: '草稿已保存在本机',
  hasDraft: '有本机草稿',
  abandon: '放弃草稿',
  confirmAbandon: '清空草稿并打开空白表单？',
  unknownTime: '保存时间未知',
};
export const SUBMIT_LOCK_MS = 500;
