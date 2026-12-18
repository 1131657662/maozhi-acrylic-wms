import { createContext, useContext, useEffect, useRef, type DependencyList, type ReactNode } from 'react';

/**
 * P23 Wave 3：业务配置页头的动作槽。
 * 三个页签各自把“本页唯一主操作/次操作”发布到 `ConfigurationPage` 的 `PageShell actions`，
 * 不把面板内部状态上提、不新增路由/全局壳改动。切换页签时旧面板清理、新面板发布。
 */
export const ConfigurationPageActionsContext = createContext<((actions: ReactNode | null) => void) | null>(null);

export function useConfigurationPageActions(active: boolean, build: () => ReactNode, deps: DependencyList): void {
  const set = useContext(ConfigurationPageActionsContext);
  const buildRef = useRef(build);
  buildRef.current = build;
  useEffect(() => {
    if (!set || !active) return;
    set(buildRef.current());
    return () => set(null);
    // 调用方显式给出重建动作的依赖（例如管理员/离线/加载状态）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set, active, ...deps]);
}
