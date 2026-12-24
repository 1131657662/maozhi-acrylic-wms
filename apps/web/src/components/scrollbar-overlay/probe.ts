import { chooseSystemMode, type SystemScrollbarMode } from './geometry';

type ProbeMode = SystemScrollbarMode | undefined;

interface ProbeOverrideWindow extends Window {
  /** Deterministic QA seam: lets a test simulate the measured system result without changing OS settings. */
  __WMS_SCROLLBAR_PROBE_MODE__?: ProbeMode;
}

/** Measure a hidden classic scrollbar with overflow: scroll; 0 means overlay bars. */
export function measureClassicScrollbarWidth(doc: Document = document): number {
  const probe = doc.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;left:-9999px;top:0;width:100px;height:100px;overflow:scroll;visibility:hidden;pointer-events:none;';
  doc.body.appendChild(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return Number.isFinite(width) && width > 0 ? width : 0;
}

export function readSystemScrollbarMode(doc: Document = document): SystemScrollbarMode {
  const override = (doc.defaultView as ProbeOverrideWindow | null)?.__WMS_SCROLLBAR_PROBE_MODE__;
  if (override === 'always' || override === 'scroll') return override;
  return chooseSystemMode(measureClassicScrollbarWidth(doc));
}

export interface SystemScrollbarProbe {
  getMode(): SystemScrollbarMode;
  refresh(): SystemScrollbarMode;
  dispose(): void;
}

/** Re-measure on resize and when the window regains focus; callers receive mode changes only. */
export function createSystemScrollbarProbe(
  onChange: (mode: SystemScrollbarMode) => void,
  win: Window = window,
): SystemScrollbarProbe {
  const doc = win.document;
  let mode = readSystemScrollbarMode(doc);
  const listener = () => {
    const next = readSystemScrollbarMode(doc);
    if (next !== mode) {
      mode = next;
      onChange(mode);
    }
  };
  win.addEventListener('resize', listener);
  win.addEventListener('focus', listener);
  return {
    getMode: () => mode,
    refresh: () => {
      const next = readSystemScrollbarMode(doc);
      if (next !== mode) {
        mode = next;
        onChange(mode);
      }
      return mode;
    },
    dispose: () => {
      win.removeEventListener('resize', listener);
      win.removeEventListener('focus', listener);
    },
  };
}
