export const bookingDateCopy = {
  label: '业务日期',
  hint: '默认原单业务日；可改选为今天或更早的合法日期，不能晚于今天。',
  placeholder: '选择业务日期',
  unknown: '未记录（按操作日归集）',
  noneSelected: '未选择',
  original: (dates: string) => `原业务日：${dates}`,
  next: (date: string) => `新业务日：${date}`,
  reverseEffect:
    '业务日期只决定本次反向流水的归属日，不改变撤销数量；原单、原流水与单号保留；截止库存（as-of）与导出按新日期重算。',
  correctionEffect:
    '业务日期只决定本次差额流水的归属日，不改变更正数量；原单数字保留；截止库存（as-of）与导出按新日期重算。',
  batchLabel: '业务日期（可选）',
  batchHint: '留空时逐单按各自原业务日；填写后本次批量撤销的全部反向流水记到该日。',
  batchRange: (first: string, last: string) => (first === last ? first : `${first} ~ ${last}`),
};
