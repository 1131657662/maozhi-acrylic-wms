/** 重开期间弹窗只有原因与确认勾选：任一项有用户输入即视为未保存。 */
export function reopenFormDirty(reason: string, confirmed: boolean): boolean {
  return reason.trim() !== '' || confirmed;
}
