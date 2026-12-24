import { useLayoutEffect } from 'react';
import { ScrollbarOverlayController } from './engine';

/**
 * Mounts the single shared overlay-scrollbar controller. It renders only decorative bars
 * (aria-hidden, not focusable); the scrolling elements stay natively scrollable/focusable.
 */
export function ScrollbarOverlay() {
  useLayoutEffect(() => {
    const controller = new ScrollbarOverlayController(window);
    controller.start();
    return () => controller.destroy();
  }, []);
  return null;
}
