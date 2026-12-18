import { useEffect } from 'react';

/**
 * P23-18：弹层/抽屉关闭后恢复触发点焦点（记录挂载时的 activeElement，卸载时若仍在文档中则聚焦）。
 * 与本组既有 antd Drawer/Modal 行为叠加；仅当触发元素仍存在时聚焦，不制造错误焦点。
 */
export function useRestoreFocus(): void {
  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (trigger && document.contains(trigger)) trigger.focus();
    };
  }, []);
}
