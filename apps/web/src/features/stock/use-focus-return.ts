import { useRef } from 'react';

/** P20 Wave 5 U-01：条件挂载的弹层关闭后，把焦点归还到触发按钮/原单元格。 */
export function useFocusReturn<T extends HTMLElement = HTMLElement>() {
  const target = useRef<T | null>(null);
  const remember = (node: HTMLElement | null | undefined) => {
    if (node) target.current = node as T;
  };
  const rememberActive = () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement)
      target.current = document.activeElement as T;
  };
  const returnFocus = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const node = target.current;
        if (node?.isConnected) node.focus({ preventScroll: true });
      }),
    );
  };
  return { remember, rememberActive, returnFocus };
}
