import {
  TRIP_DATE_CORRECTION_REASON_MAX,
  TRIP_DATE_CORRECTION_REASON_MIN,
} from '@wms/contracts';

export const tripDateCopy = {
  edit: '更正本趟业务日期',
  title: (tripNo: number) => `更正本趟业务日期 · 第 ${tripNo} 趟`,
  intro: '只调整该趟的有效业务日期与确认流水归属日；其他趟、车号与数量不变。',
  current: '当前有效业务日期',
  original: '原始业务日期',
  next: '新业务日期',
  reason: '更正原因',
  reasonPlaceholder: `说明本次更正原因（${TRIP_DATE_CORRECTION_REASON_MIN}–${TRIP_DATE_CORRECTION_REASON_MAX} 字）`,
  reasonRule: `请填写 ${TRIP_DATE_CORRECTION_REASON_MIN}–${TRIP_DATE_CORRECTION_REASON_MAX} 个字的更正原因`,
  backdate: '我确认回填超过 3 个月的业务日期，并已核对原始凭据',
  blocked: '该趟暂不能更正业务日期',
  historyTitle: '该趟日期更正记录',
  historyEmpty: '该趟还没有日期更正记录',
  seq: '序号',
  before: '原日期',
  after: '新日期',
  actor: '操作人',
  createdAt: '操作时间',
  submit: '提交更正',
  cancel: '取消',
  success: (tripNo: number) => `第 ${tripNo} 趟业务日期已更正`,
  failed: '更正未完成，请核对后重试',
  periodClosed: '该月已关账，不能移动库存流水；请先由管理员重开该月',
  statementHint: '已生成的月单不会自动改写；如需更新，请到「货主对账单」生成该月更正版。',
  noDate: '未记录',
  leaveHint: '放弃后本次填写的新日期、原因与超期勾选都不会保留；继续编辑可留在本抽屉。',
} as const;

export const TRIP_DATE_UI = {
  drawerWidth: 620,
  tableWidth: 720,
} as const;
