/**
 * 自定义字段值区文案（P2-4，P2_SPEC §3.5）：表单、详情与抽屉共用；
 * 只出现中文业务词，不展示字段键/内部 ID。
 */
export const customFieldCopy = {
  section: '自定义字段',
  lineSection: '明细自定义字段',
  formHint: '由「字段配置」决定显示内容；标星项须填写后才能提交。',
  required: (label: string) => `「${label}」为必填项`,
  empty: '—',
  history: '停用字段历史值',
  historyHint: '已停用的字段不再进入新表单，历史值只读保留。',
  inactiveTag: '已停用',
  loading: '正在加载自定义字段',
  failed: '自定义字段暂时无法读取，请刷新页面后重试',
  yes: '是',
  no: '否',
  optionPlaceholder: '请选择',
  textPlaceholder: '请输入',
  numberPlaceholder: '请输入数字',
  datePlaceholder: '请选择日期',
  booleanRequired: (label: string) => `请选择「${label}」`,
} as const;
